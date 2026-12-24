// EXN-INT-*: expenses, their categories, access and export.
// @covers: /api/expenses, /api/expenses/[id], /api/expenses/categories, /api/expenses/categories/[id], /api/expenses/export (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PATCH as changeCategory, DELETE as removeCategory } from "@/app/api/expenses/categories/[id]/route";
import { POST as addCategory } from "@/app/api/expenses/categories/route";
import { GET as exportExpenses } from "@/app/api/expenses/export/route";
import { DELETE as remove, PUT as update } from "@/app/api/expenses/[id]/route";
import { POST as create } from "@/app/api/expenses/route";
import { addDays, toCalendarDate } from "@/lib/dates";
import { DEFAULT_CATEGORY_KEYS, listCategories } from "@/lib/expenses/categories";
import { listExpenses, parseExpenseListQuery } from "@/lib/expenses/list";
import { clearRateLimiters } from "@/lib/rate-limit";

import { excelDate, readXlsx } from "../../helpers/xlsx";
import { createUser, createUserWithWorkspace, db, request, routeParams, signInAs, waitFor } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const today = toCalendarDate(new Date(), "Asia/Jakarta");

const workspace = async () => {
  const context = await createUserWithWorkspace();
  signInAs(context.user);
  const categories = await listCategories(db, context.organization.id);
  const category = (key: string) => categories.find((entry) => entry.key === key)!.id;
  return { ...context, category };
};

type Body = Record<string, unknown>;
const body = (categoryId: string, extra: Body = {}): Body => ({ spentOn: today, vendor: "Tokopedia", categoryId, currency: "IDR", amount: 111_000, tax: 11_000, ...extra });
const post = (data: Body) => create(request("/api/expenses", { method: "POST", body: data }), routeParams({}));
const put = (id: string, data: Body) => update(request(`/api/expenses/${id}`, { method: "PUT", body: data }), routeParams({ id }));
const del = (id: string) => remove(request(`/api/expenses/${id}`, { method: "DELETE" }), routeParams({ id }));
const newCategory = (name: string) => addCategory(request("/api/expenses/categories", { method: "POST", body: { name } }), routeParams({}));
const patchCategory = (id: string, data: Body) => changeCategory(request(`/api/expenses/categories/${id}`, { method: "PATCH", body: data }), routeParams({ id }));
const delCategory = (id: string) => removeCategory(request(`/api/expenses/categories/${id}`, { method: "DELETE" }), routeParams({ id }));
const download = (query: string) => exportExpenses(request(`/api/expenses/export?${query}`), routeParams({}));
const dataOf = async (response: Response) => (await response.json()).data;
const codeOf = async (response: Response) => [response.status, (await response.json()).code];

beforeEach(() => clearRateLimiters());

describe("EXN-INT-01 expenses", () => {
  it("creates, changes and deletes an expense, with an audit entry for each", async () => {
    const { user, organization, category } = await workspace();
    const client = await db.client.create({ data: { name: "Acme", userId: user.id, organizationId: organization.id } });
    const response = await post(body(category("supplies"), { clientId: client.id, note: "  Meja  ", source: "scan" }));
    expect(response.status).toBe(201);
    const { id } = await dataOf(response);
    const stored = await db.expense.findUniqueOrThrow({ where: { id } });
    expect(stored).toMatchObject({ vendor: "Tokopedia", amount: 111_000, tax: 11_000, note: "Meja", source: "scan", clientId: client.id, createdById: user.id, organizationId: organization.id });
    expect(stored.spentOn.toISOString()).toBe(`${today}T00:00:00.000Z`);

    expect((await put(id, body(category("travel"), { amount: 1_050, tax: 0, currency: "USD", spentOn: "2026-01-31" }))).status).toBe(200);
    expect(await db.expense.findUniqueOrThrow({ where: { id } })).toMatchObject({ amount: 1_050, tax: 0, currency: "USD", clientId: null, note: null, source: "scan" });

    expect((await del(id)).status).toBe(200);
    expect(await codeOf(await del(id))).toEqual([404, "EXPENSE_NOT_FOUND"]);
    const actions = await waitFor(async () => {
      const entries = await db.auditLog.findMany({ where: { tenantId: organization.id, entity: "Expense" }, orderBy: { createdAt: "asc" } });
      return entries.length === 3 && entries;
    });
    expect(actions.map(({ action }) => action).sort()).toEqual(["EXPENSE_CREATE", "EXPENSE_DELETE", "EXPENSE_UPDATE"]);
    expect(actions.find(({ action }) => action === "EXPENSE_UPDATE")?.details).toMatchObject({ amount: 1_050, previous: { amount: 111_000, currency: "IDR" } });
  });

  it("refuses invalid amounts, dates and references", async () => {
    const { organization, category } = await workspace();
    const supplies = category("supplies");
    for (const extra of [{ amount: 0 }, { amount: -5 }, { amount: 10.5 }, { tax: 111_001 }, { tax: -1 }, { spentOn: "2026-02-30" }, { spentOn: "31/01/2026" }, { vendor: " " }, { currency: "XXX" }, { organizationId: "x" }, { source: "import" }]) {
      expect((await post(body(supplies, extra))).status, JSON.stringify(extra)).toBe(400);
    }
    expect(await codeOf(await post(body(supplies, { spentOn: addDays(today, 1) })))).toEqual([400, "EXPENSE_IN_FUTURE"]);
    expect(await codeOf(await post(body(supplies, { clientId: "missing" })))).toEqual([404, "CLIENT_NOT_FOUND"]);
    expect(await codeOf(await post(body("missing")))).toEqual([404, "CATEGORY_NOT_FOUND"]);
    expect(await db.expense.count({ where: { organizationId: organization.id } })).toBe(0);
  });

  it("deletes a workspace with its expenses, and keeps an expense whose client is deleted", async () => {
    const { user, organization, category } = await workspace();
    const client = await db.client.create({ data: { name: "Acme", userId: user.id, organizationId: organization.id } });
    const { id } = await dataOf(await post(body(category("supplies"), { clientId: client.id })));
    await db.client.delete({ where: { id: client.id } });
    expect(await db.expense.findUniqueOrThrow({ where: { id } })).toMatchObject({ clientId: null });
    await db.organization.delete({ where: { id: organization.id } });
    expect(await db.expense.count({ where: { id } })).toBe(0);
    expect(await db.expenseCategory.count({ where: { organizationId: organization.id } })).toBe(0);
  });
});

describe("EXN-INT-02 list and export", () => {
  it("filters, sorts, totals per currency, and exports what is on screen", async () => {
    const { user, organization, category } = await workspace();
    const client = await db.client.create({ data: { name: "PT Garuda", userId: user.id, organizationId: organization.id } });
    await post(body(category("meals"), { vendor: "Kopi", spentOn: "2026-01-31", amount: 50_000, tax: 0, clientId: client.id }));
    await post(body(category("meals"), { vendor: "=Bakso", spentOn: "2026-02-01", amount: 30_000, tax: 0 }));
    await post(body(category("software"), { vendor: "Figma", spentOn: "2026-02-15", amount: 1_500, tax: 150, currency: "USD", note: "Annual" }));

    const list = async (params: Record<string, string>) => {
      const { expenses, totals, pagination } = await listExpenses(db, organization.id, parseExpenseListQuery(params));
      return { vendors: expenses.map(({ vendor }) => vendor), totals, total: pagination.total };
    };
    expect(await list({})).toEqual({
      vendors: ["Figma", "=Bakso", "Kopi"],
      totals: [{ currency: "IDR", amount: 80_000 }, { currency: "USD", amount: 1_500 }],
      total: 3,
    });
    expect((await list({ q: "garuda" })).vendors).toEqual(["Kopi"]);
    expect((await list({ q: "annual" })).vendors).toEqual(["Figma"]);
    expect((await list({ category: category("meals"), sort: "amount", dir: "asc" })).vendors).toEqual(["=Bakso", "Kopi"]);
    expect(await list({ from: "2026-02-01", to: "2026-02-01" })).toMatchObject({ vendors: ["=Bakso"], total: 1 });
    expect((await list({ currency: "usd" })).totals).toEqual([{ currency: "USD", amount: 1_500 }]);

    const response = await download("from=2026-02-01&sort=date&dir=asc");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="expenses-\d{4}-\d{2}-\d{2}\.xlsx"$/);
    const [{ rows }] = readXlsx(new Uint8Array(await response.arrayBuffer()));
    expect(rows).toHaveLength(3);
    expect(rows[1].slice(1, 3).map(({ value }) => value)).toEqual(["=Bakso", "Meals"]);
    expect(excelDate(Number(rows[2][0].value))).toBe("2026-02-15");
    expect(rows[2].slice(4, 7)).toEqual([
      { type: "number", value: 15, format: "#,##0.00" },
      { type: "number", value: 1.5, format: "#,##0.00" },
      { type: "text", value: "USD", format: "@" },
    ]);
    expect(await (await download("format=csv")).text()).toContain("2026-02-01,'=Bakso,Meals,,30000,0,IDR,,Entered by hand");
    expect(await codeOf(await download("format=pdf"))).toEqual([400, "INVALID_FORMAT"]);
  });
});

describe("EXN-INT-03 categories", () => {
  it("creates the defaults once, also when two requests come first", async () => {
    const { organization } = await createUserWithWorkspace();
    await Promise.all([listCategories(db, organization.id), listCategories(db, organization.id)]);
    expect((await listCategories(db, organization.id)).map(({ key }) => key).sort()).toEqual([...DEFAULT_CATEGORY_KEYS].sort());
  });

  it("archives a used category without changing its expenses, and deletes only unused own ones", async () => {
    const { category } = await workspace();
    const own = await dataOf(await newCategory(" Sewa studio "));
    expect(own).toMatchObject({ name: "Sewa studio", key: null });
    expect(await codeOf(await newCategory("sewa STUDIO"))).toEqual([409, "CATEGORY_EXISTS"]);
    expect((await patchCategory(own.id, { name: "Studio" })).status).toBe(200);
    expect(await codeOf(await patchCategory(category("meals"), { name: "Food" }))).toEqual([409, "CATEGORY_IS_DEFAULT"]);

    const expense = await dataOf(await post(body(own.id)));
    expect(await codeOf(await delCategory(own.id))).toEqual([409, "CATEGORY_IN_USE"]);
    expect(await codeOf(await delCategory(category("meals")))).toEqual([409, "CATEGORY_IN_USE"]);
    expect((await patchCategory(own.id, { archived: true })).status).toBe(200);
    expect(await codeOf(await post(body(own.id)))).toEqual([404, "CATEGORY_NOT_FOUND"]);
    // The expense that already has it can still be corrected.
    expect((await put(expense.id, body(own.id, { amount: 5_000, tax: 0 }))).status).toBe(200);
    expect((await patchCategory(own.id, { archived: false })).status).toBe(200);
    expect((await post(body(own.id))).status).toBe(201);

    const unused = await dataOf(await newCategory("Salah"));
    expect((await delCategory(unused.id)).status).toBe(200);
    expect(await db.expenseCategory.count({ where: { id: unused.id } })).toBe(0);
    for (const invalid of [{ name: "" }, { name: "x".repeat(61) }, { archived: "yes" }, { key: "meals" }]) expect((await patchCategory(own.id, invalid)).status).toBe(400);
  });
});

describe("EXN-INT-04 access", () => {
  it("is closed to other workspaces, viewers and visitors", async () => {
    const owner = await workspace();
    const expense = await dataOf(await post(body(owner.category("supplies"))));
    const own = await dataOf(await newCategory("Studio"));
    const onExisting = (categoryId: string) => [put(expense.id, body(categoryId)), del(expense.id), patchCategory(own.id, { archived: true }), delCategory(own.id)];
    const statuses = async (responses: Promise<Response>[]) => (await Promise.all(responses)).map(({ status }) => status);

    const stranger = await workspace();
    expect(await statuses(onExisting(stranger.category("supplies")))).toEqual([404, 404, 404, 404]);
    // Nor can another workspace's category or client be used.
    expect(await codeOf(await post(body(owner.category("supplies"))))).toEqual([404, "CATEGORY_NOT_FOUND"]);
    const foreignClient = await db.client.create({ data: { name: "Secret", userId: owner.user.id, organizationId: owner.organization.id } });
    expect(await codeOf(await post(body(stranger.category("supplies"), { clientId: foreignClient.id })))).toEqual([404, "CLIENT_NOT_FOUND"]);
    const [{ rows }] = readXlsx(new Uint8Array(await (await download("")).arrayBuffer()));
    expect(rows).toHaveLength(1);
    expect((await download(`organizationId=${owner.organization.id}`)).status).toBe(403);

    const viewer = await createUser();
    await db.membership.create({ data: { organizationId: owner.organization.id, userId: viewer.id, role: "VIEWER" } });
    await db.user.update({ where: { id: viewer.id }, data: { activeOrganizationId: owner.organization.id } });
    signInAs(viewer);
    const writes = () => [post(body(owner.category("supplies"))), newCategory("x"), ...onExisting(owner.category("supplies"))];
    expect(await statuses(writes())).toEqual(Array(6).fill(403));
    expect((await download("")).status).toBe(200);

    signInAs(null);
    expect(await statuses([...writes(), download("")])).toEqual(Array(7).fill(401));
    expect(await db.expense.findUniqueOrThrow({ where: { id: expense.id } })).toMatchObject({ amount: 111_000 });
  });
});
