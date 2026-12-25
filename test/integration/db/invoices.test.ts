// INV-INT-*: the invoice routes against a real database: amounts, numbering,
// status changes, revisions of issued invoices and workspace isolation.
// @covers: /api/invoices, /api/invoices/[id], /api/invoices/[id]/pdf (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as listInvoices, POST as postInvoice } from "@/app/api/invoices/route";
import { DELETE, GET, PATCH, PUT } from "@/app/api/invoices/[id]/route";
import { GET as getPdf } from "@/app/api/invoices/[id]/pdf/route";
import { createInvoice as createInvoiceRecord } from "@/lib/invoices/service";
import { clearRateLimiters } from "@/lib/rate-limit";

import { extractPdfText } from "../../helpers/pdf-text";
import { createUser, createUserWithWorkspace, createWorkspace, db, request, routeParams, signInAs, waitFor } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const items = [
  { name: "UI Design", qty: 2, price: 750_000 },
  { name: "UX Research", qty: 1, price: 500_000 },
];
const draft = (overrides: Record<string, unknown> = {}) => ({
  client: "PT Kreatif",
  items,
  taxes: [{ name: "PPN", rateBps: 1_100 }],
  dueAt: null,
  ...overrides,
});

const post = (body: unknown, organizationId?: string) =>
  postInvoice(request(`/api/invoices${organizationId ? `?organizationId=${organizationId}` : ""}`, { method: "POST", body }), routeParams({}));
const create = async (overrides: Record<string, unknown> = {}) => {
  const response = await post(draft(overrides));
  expect(response.status).toBe(201);
  return (await response.json()).data;
};
const put = (id: string, body: Record<string, unknown>) =>
  PUT(request(`/api/invoices/${id}`, { method: "PUT", body: { id, ...body } }), routeParams({ id }));
const patch = (id: string, body: unknown) => PATCH(request(`/api/invoices/${id}`, { method: "PATCH", body }), routeParams({ id }));

beforeEach(() => clearRateLimiters());

const month = (date: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" }).format(date).replace("-", "");

describe("INV-INT-01 creating an invoice", () => {
  it("computes every amount on the server and numbers the invoice", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);

    const invoice = await create({ subtotal: 1, tax: 1, total: 1 });

    expect(invoice).toMatchObject({
      number: `INV-${month(new Date(), "Asia/Jakarta")}-001`,
      status: "DRAFT",
      subtotal: 2_000_000,
      tax: 220_000,
      total: 2_220_000,
      currency: "IDR",
      organizationId: organization.id,
      userId: user.id,
      taxes: [{ name: "PPN", rateBps: 1_100, base: 2_000_000, amount: 220_000 }],
    });
  });

  it("keeps cents, so 10.50 does not become 11", async () => {
    const { user } = await createUserWithWorkspace();
    signInAs(user);

    const invoice = await create({ currency: "USD", items: [{ name: "Work", qty: 3, price: 1_050 }], taxes: [] });

    expect(invoice).toMatchObject({ currency: "USD", subtotal: 3_150, tax: 0, total: 3_150 });
    const stored = await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.total).toBe(3_150);
  });

  it.each([
    ["no items", { items: [] }],
    ["no client", { client: "" }],
    ["fractional minor units", { items: [{ name: "Work", qty: 1, price: 10.5 }] }],
    ["a negative price", { items: [{ name: "Work", qty: 1, price: -1 }] }],
    ["an unknown currency", { currency: "XXX" }],
    ["a tax above 100%", { taxes: [{ name: "PPN", rateBps: 10_001 }] }],
    ["an initial status of PAID", { status: "PAID" }],
    ["an amount that cannot be stored exactly", { items: [{ name: "Work", qty: 1_000_000, price: 9_000_000_000_000 }] }],
  ])("rejects %s and writes nothing", async (_name, overrides) => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);

    expect((await post(draft(overrides))).status).toBe(400);
    expect(await db.invoice.count({ where: { organizationId: organization.id } })).toBe(0);
  });

  it("does not accept a client of another workspace", async () => {
    const other = await createUserWithWorkspace();
    const foreign = await db.client.create({ data: { name: "Foreign", userId: other.user.id, organizationId: other.organization.id } });
    const { user } = await createUserWithWorkspace();
    signInAs(user);

    const response = await post(draft({ clientId: foreign.id }));

    expect(response.status).toBe(404);
    expect((await response.json()).code).toBe("CLIENT_NOT_FOUND");
  });
});

describe("INV-INT-02 numbering", () => {
  it("gives concurrent creates consecutive numbers without duplicates", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    const period = month(new Date(), "Asia/Jakarta");

    const responses = await Promise.all(Array.from({ length: 12 }, () => post(draft())));

    expect(responses.map((response) => response.status)).toEqual(Array(12).fill(201));
    const numbers = await db.invoice.findMany({ where: { organizationId: organization.id }, select: { number: true } });
    expect(numbers.map(({ number }) => number).sort()).toEqual(
      Array.from({ length: 12 }, (_, index) => `INV-${period}-${String(index + 1).padStart(3, "0")}`),
    );
  });

  it("numbers workspaces independently, and by the month in their time zone", async () => {
    const { user, organization } = await createUserWithWorkspace();
    const second = await createWorkspace(user);
    await db.organization.update({ where: { id: second.id }, data: { timeZone: "America/New_York" } });
    // 2027-01-01 00:30 in Jakarta, still 2026-12-31 in New York.
    const issuedAt = new Date("2026-12-31T17:30:00.000Z");
    const content = { ...draft(), currency: "IDR", taxes: [], issuedAt };
    const actor = (organizationId: string) => ({ organizationId, userId: user.id, source: "app" });

    expect((await createInvoiceRecord(db, actor(organization.id), content)).number).toBe("INV-202701-001");
    expect((await createInvoiceRecord(db, actor(second.id), content)).number).toBe("INV-202612-001");
    expect((await createInvoiceRecord(db, actor(second.id), content)).number).toBe("INV-202612-002");
  });

  it("never reuses the number of a deleted invoice, and leaves no gap after a failed create", async () => {
    const { user } = await createUserWithWorkspace();
    signInAs(user);
    const first = await create();
    expect((await DELETE(request(`/api/invoices/${first.id}`, { method: "DELETE" }), routeParams({ id: first.id }))).status).toBe(204);
    await expect(
      db.$transaction(async (tx) => {
        const { insertInvoice } = await import("@/lib/invoices/service");
        await insertInvoice(tx, { organizationId: first.organizationId, userId: user.id, source: "app" }, { ...draft(), currency: "IDR" });
        throw new Error("later step failed");
      }),
    ).rejects.toThrow("later step failed");

    expect((await create()).number).toMatch(/-002$/);
  });
});

describe("INV-INT-03 changing an invoice", () => {
  it("replaces a draft and recomputes its amounts, whatever totals the caller sends", async () => {
    const { user } = await createUserWithWorkspace();
    signInAs(user);
    const invoice = await create();

    const response = await put(invoice.id, {
      ...draft({ items: [{ name: "Design", qty: 1, price: 500_000 }], subtotal: 400_000, total: 400_000, tax: 0 }),
      issuedAt: invoice.issuedAt,
    });

    expect(response.status).toBe(200);
    expect((await response.json()).data).toMatchObject({ subtotal: 500_000, tax: 55_000, total: 555_000, number: invoice.number });
  });

  it("refuses to change the content of an issued invoice without a reason, and records the reason", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    const invoice = await create({ status: "SENT" });
    const changed = { ...draft({ items: [{ name: "Design", qty: 1, price: 1 }] }), issuedAt: invoice.issuedAt };

    const refused = await put(invoice.id, changed);
    expect(refused.status).toBe(409);
    expect((await refused.json()).code).toBe("INVOICE_ISSUED");

    // Notes and due date are not what was agreed on, so they stay editable.
    expect((await put(invoice.id, { ...draft({ notes: "New note" }), issuedAt: invoice.issuedAt })).status).toBe(200);

    expect((await put(invoice.id, { ...changed, revisionReason: "Wrong price" })).status).toBe(200);
    const entry = await waitFor(async () => {
      const rows = await db.auditLog.findMany({ where: { tenantId: organization.id, entityId: invoice.id, action: "INVOICE_UPDATE" } });
      return rows.find((row) => (row.details as { revisionReason?: string }).revisionReason);
    });
    expect(entry.details).toMatchObject({ revisionReason: "Wrong price", previousTotal: 2_220_000, total: 1 });
  });

  it("changes only the status with PATCH: amounts and currency stay", async () => {
    const { user } = await createUserWithWorkspace();
    signInAs(user);
    const invoice = await create({ currency: "USD", items: [{ name: "Work", qty: 1, price: 10_050 }], status: "SENT" });

    const response = await patch(invoice.id, { status: "PAID" });
    const { data } = await response.json();

    expect(response.status).toBe(200);
    expect(data).toMatchObject({ status: "PAID", currency: "USD", subtotal: 10_050, total: invoice.total, items: invoice.items });
    expect(data.paidAt).not.toBeNull();
    expect((await patch(invoice.id, { status: "PAID", total: 1 })).status).toBe(400);
  });

  it("deletes an invoice of the workspace", async () => {
    const { user } = await createUserWithWorkspace();
    signInAs(user);
    const invoice = await create();
    expect((await DELETE(request(`/api/invoices/${invoice.id}`, { method: "DELETE" }), routeParams({ id: invoice.id }))).status).toBe(204);
    expect(await db.invoice.findUnique({ where: { id: invoice.id } })).toBeNull();
  });
});

describe("INV-INT-04 access", () => {
  it("answers 401 without a session on every method", async () => {
    signInAs(null);
    const params = routeParams({ id: "x" });
    const responses = await Promise.all([
      listInvoices(request("/api/invoices"), routeParams({})),
      post(draft()),
      GET(request("/api/invoices/x"), params),
      put("x", draft({ issuedAt: new Date().toISOString() })),
      patch("x", { status: "PAID" }),
      DELETE(request("/api/invoices/x", { method: "DELETE" }), params),
      getPdf(request("/api/invoices/x/pdf"), params),
    ]);
    expect(responses.map((response) => response.status)).toEqual(Array(7).fill(401));
  });

  it("lets a viewer read but not write", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    const invoice = await create();
    const viewer = await createUser();
    await db.membership.create({ data: { organizationId: organization.id, userId: viewer.id, role: "VIEWER" } });
    await db.user.update({ where: { id: viewer.id }, data: { activeOrganizationId: organization.id } });
    signInAs(viewer);

    expect((await GET(request(`/api/invoices/${invoice.id}`), routeParams({ id: invoice.id }))).status).toBe(200);
    expect((await post(draft())).status).toBe(403);
    expect((await patch(invoice.id, { status: "PAID" })).status).toBe(403);
    expect((await DELETE(request(`/api/invoices/${invoice.id}`, { method: "DELETE" }), routeParams({ id: invoice.id }))).status).toBe(403);
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe("DRAFT");
  });

  it("answers 404 for another workspace's invoice and never touches it", async () => {
    const owner = await createUserWithWorkspace();
    signInAs(owner.user);
    const invoice = await create();
    const stranger = await createUserWithWorkspace();
    signInAs(stranger.user);
    const params = routeParams({ id: invoice.id });

    expect((await GET(request(`/api/invoices/${invoice.id}`), params)).status).toBe(404);
    expect((await getPdf(request(`/api/invoices/${invoice.id}/pdf`), params)).status).toBe(404);
    expect((await put(invoice.id, { ...draft({ client: "Hijacked" }), issuedAt: invoice.issuedAt })).status).toBe(404);
    expect((await patch(invoice.id, { status: "PAID" })).status).toBe(404);
    expect((await DELETE(request(`/api/invoices/${invoice.id}`, { method: "DELETE" }), params)).status).toBe(404);
    expect((await post(draft(), owner.organization.id)).status).toBe(403);
    expect(await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).toMatchObject({ client: "PT Kreatif", status: "DRAFT" });
  });
});

describe("INV-INT-05 list", () => {
  it("adds up paid invoices per currency, never across currencies", async () => {
    const { user } = await createUserWithWorkspace();
    signInAs(user);
    const paid = [
      await create({ currency: "IDR", items: [{ name: "a", qty: 1, price: 100_000 }], taxes: [], status: "SENT" }),
      await create({ currency: "USD", items: [{ name: "b", qty: 1, price: 1_050 }], taxes: [], status: "SENT" }),
      await create({ currency: "USD", items: [{ name: "c", qty: 1, price: 2_000 }], taxes: [], status: "SENT" }),
    ];
    for (const invoice of paid) await patch(invoice.id, { status: "PAID" });
    await create({ currency: "USD", taxes: [] });

    const body = await (await listInvoices(request("/api/invoices"), routeParams({}))).json();

    expect(body.stats.revenue).toHaveLength(2);
    expect(body.stats.revenue).toEqual(
      expect.arrayContaining([expect.objectContaining({ currency: "IDR", amount: 100_000 }), expect.objectContaining({ currency: "USD", amount: 3_050 })]),
    );
    expect(body.filterCounts).toMatchObject({ ALL: 4, PAID: 3, DRAFT: 1 });
    expect((await listInvoices(request("/api/invoices?status=bogus"), routeParams({}))).status).toBe(400);
  });
});

describe("INV-INT-06 PDF", () => {
  it("prints the invoice in its own currency with its number and amounts", async () => {
    const { user } = await createUserWithWorkspace();
    signInAs(user);
    const invoice = await create({ currency: "USD", items: [{ name: "Consulting", qty: 2, price: 1_050 }], taxes: [] });

    const response = await getPdf(request(`/api/invoices/${invoice.id}/pdf`), routeParams({ id: invoice.id }));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    const text = await extractPdfText(Buffer.from(await response.arrayBuffer()));
    expect(text).toContain(invoice.number);
    expect(text).toContain("$21.00");
    expect(text).not.toContain("Rp");
  });
});
