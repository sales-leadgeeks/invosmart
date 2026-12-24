// LIFE-INT-*: exporting a workspace and an account, handing a workspace over,
// closing it, deleting an account, and what the retention job erases later.
// @covers: /api/workspaces/[id], /api/workspaces/[id]/owner, /api/workspaces/[id]/export, /api/account, /api/account/export (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DELETE as removeAccount } from "@/app/api/account/route";
import { GET as accountExport } from "@/app/api/account/export/route";
import { GET as sharedPdf } from "@/app/api/share/invoices/[id]/pdf/route";
import { DELETE as closeRoute } from "@/app/api/workspaces/[id]/route";
import { GET as workspaceExport } from "@/app/api/workspaces/[id]/export/route";
import { PUT as transfer } from "@/app/api/workspaces/[id]/owner/route";
import { openPortal, portalLink } from "@/lib/clients/portal";
import { hash } from "@/lib/hash";
import { createInvoiceShareToken } from "@/lib/invoice-delivery";
import { clearRateLimiters } from "@/lib/rate-limit";
import { purgeClosedWorkspaces } from "@/lib/retention/closed-workspaces";
import { readRetentionConfig } from "@/lib/retention/purge";
import { createUserWithPersonalWorkspace, resolveWorkspaceContext } from "@/lib/workspaces";

import { createInvoice, createMember, createUserWithWorkspace, DAY_MS, db, request, routeParams, signInAs, uid, waitFor } from "./harness/fixtures";
import { readXlsx } from "../../helpers/xlsx";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
// Runs the work at once: there is no request to finish in a test.
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), after: (work: () => Promise<unknown>) => void work() }));

const sheetsOf = async (response: Response) => readXlsx(new Uint8Array(await response.arrayBuffer()));
const PASSWORD = "Correct-Horse-9";
const withPassword = async (userId: string) => db.user.update({ where: { id: userId }, data: { password: await hash(PASSWORD) } });
const close = (id: string, confirm: unknown = PASSWORD) => closeRoute(request(`/api/workspaces/${id}`, { method: "DELETE", body: { confirm } }), routeParams({ id }));
const handOver = (id: string, membershipId: string, confirm = PASSWORD) =>
  transfer(request(`/api/workspaces/${id}/owner`, { method: "PUT", body: { membershipId, confirm } }), routeParams({ id }));
const remove = (confirm = PASSWORD) => removeAccount(request("/api/account", { method: "DELETE", body: { confirm } }));
const codeOf = async (response: Response) => [response.status, (await response.json()).code];
const membership = (organizationId: string, userId: string) => db.membership.findFirstOrThrow({ where: { organizationId, userId } });

/** A workspace with one row of everything that closing has to think about. */
const furnished = async () => {
  const { user, organization } = await createUserWithWorkspace();
  await withPassword(user.id);
  const own = { organizationId: organization.id, userId: user.id };
  const kept = await db.client.create({ data: { ...own, name: "Billed" } });
  const unused = await db.client.create({ data: { ...own, name: "Never billed" } });
  const paid = await createInvoice({ ...own, clientId: kept.id, status: "PAID" });
  const draft = await createInvoice({ ...own, status: "DRAFT" });
  const document = { ...own, client: "Billed", currency: "IDR", items: [], subtotal: 0, tax: 0, total: 0 };
  await db.quote.create({ data: { ...document, number: `Q-${uid()}`, issuedOn: "2026-12-24" } });
  await db.recurringInvoice.create({ data: { ...document, unit: "MONTH", interval: 1, startOn: "2027-01-01", nextOn: "2027-01-01" } });
  await db.invoiceTemplate.create({ data: { ...document, name: "Monthly" } });
  await db.invoiceReminderRule.create({ data: { organizationId: organization.id, name: "Late", offsetDays: 3, channels: ["EMAIL"] } });
  await db.apiKey.create({ data: { organizationId: organization.id, createdById: user.id, name: "Key", prefix: `inv_live_${uid()}`, secretHash: uid(), scopes: ["invoices:read"] } });
  const category = await db.expenseCategory.create({ data: { organizationId: organization.id, name: "Studio" } });
  await db.expense.create({ data: { organizationId: organization.id, spentOn: new Date("2026-12-01"), vendor: "Shop", categoryId: category.id, amount: 5_000 } });
  signInAs(user);
  return { user, organization, kept, unused, paid, draft };
};

const countsOf = async (organizationId: string) => {
  const where = { organizationId };
  return {
    invoices: await db.invoice.count({ where }),
    payments: await db.payment.count({ where: { invoice: where } }),
    clients: await db.client.count({ where }),
    expenses: await db.expense.count({ where }),
    quotes: await db.quote.count({ where }),
    recurring: await db.recurringInvoice.count({ where }),
    templates: await db.invoiceTemplate.count({ where }),
    rules: await db.invoiceReminderRule.count({ where }),
    keys: await db.apiKey.count({ where }),
    members: await db.membership.count({ where }),
  };
};
const RECORDS_ONLY = { invoices: 1, payments: 1, clients: 1, expenses: 1, quotes: 0, recurring: 0, templates: 0, rules: 0, keys: 0, members: 0 };

beforeEach(() => clearRateLimiters());

describe("LIFE-INT-01 ownership", () => {
  it("moves to another member and leaves the old owner as an admin", async () => {
    const { user, organization } = await furnished();
    const colleague = await createMember(organization.id, "MEMBER");
    const target = await membership(organization.id, colleague.id);

    expect(await codeOf(await handOver(organization.id, target.id, "wrong"))).toEqual([403, "WRONG_PASSWORD"]);
    expect((await handOver(organization.id, target.id)).status).toBe(200);
    expect([(await membership(organization.id, user.id)).role, (await membership(organization.id, colleague.id)).role]).toEqual(["ADMIN", "OWNER"]);
    // The old owner cannot take it back.
    expect((await handOver(organization.id, (await membership(organization.id, user.id)).id)).status).toBe(403);
  });

  it("is for the owner only, and only to members of the same workspace", async () => {
    const { user, organization } = await furnished();
    const stranger = await createUserWithWorkspace();
    const foreign = await membership(stranger.organization.id, stranger.user.id);
    expect(await codeOf(await handOver(organization.id, foreign.id))).toEqual([404, "MEMBERSHIP_NOT_FOUND"]);
    expect(await codeOf(await handOver(organization.id, (await membership(organization.id, user.id)).id))).toEqual([409, "ALREADY_OWNER"]);

    const admin = await createMember(organization.id, "ADMIN");
    await withPassword(admin.id);
    signInAs(admin);
    const mine = await membership(organization.id, admin.id);
    expect((await handOver(organization.id, mine.id)).status).toBe(403);
    expect((await close(organization.id)).status).toBe(403);
    signInAs(stranger.user);
    expect((await handOver(organization.id, mine.id)).status).toBe(404);
    expect((await close(organization.id)).status).toBe(404);
    signInAs(null);
    expect((await close(organization.id)).status).toBe(401);
  });

  it("has one owner after two hand-overs at the same time", async () => {
    const { organization } = await furnished();
    const [first, second] = [await createMember(organization.id, "MEMBER"), await createMember(organization.id, "MEMBER")];
    const targets = await Promise.all([first, second].map(({ id }) => membership(organization.id, id)));
    const statuses = (await Promise.all(targets.map(({ id }) => handOver(organization.id, id)))).map(({ status }) => status);
    expect(statuses.sort()).toEqual([200, 404]);
    expect(await db.membership.count({ where: { organizationId: organization.id, role: "OWNER" } })).toBe(1);
  });
});

describe("LIFE-INT-02 closing a workspace", () => {
  it("keeps financial records only, ends access and links, and gives members a workspace", async () => {
    const { user, organization, kept, paid } = await furnished();
    const colleague = await createMember(organization.id, "MEMBER");
    const portal = new URL(portalLink(kept)).searchParams.get("token");
    const token = createInvoiceShareToken(paid.id);
    const openShared = () => sharedPdf(request(`/api/share/invoices/${paid.id}/pdf?token=${encodeURIComponent(token)}`), routeParams({ id: paid.id }));
    expect((await openShared()).status).toBe(200);
    expect(await openPortal(db, kept.id, portal)).not.toBeNull();

    expect(await codeOf(await close(organization.id, "wrong"))).toEqual([403, "WRONG_PASSWORD"]);
    expect((await close(organization.id, null)).status).toBe(400);
    expect((await close(organization.id)).status).toBe(200);

    expect(await countsOf(organization.id)).toEqual(RECORDS_ONLY);
    expect((await db.organization.findUniqueOrThrow({ where: { id: organization.id } })).closedAt).not.toBeNull();
    expect((await openShared()).status).toBe(404);
    expect(await openPortal(db, kept.id, portal)).toBeNull();
    for (const { id } of [user, colleague]) {
      const context = await resolveWorkspaceContext(id);
      expect(context).toMatchObject({ role: "OWNER" });
      expect(context!.organizationId).not.toBe(organization.id);
    }
    expect((await close(organization.id)).status).toBe(404);
    await waitFor(() => db.auditLog.findFirst({ where: { tenantId: organization.id, action: "WORKSPACE_CLOSE" } }));
  });
});

describe("LIFE-INT-03 deleting an account", () => {
  it("erases the person, closes workspaces only they used, and frees the address", async () => {
    const { user, organization } = await furnished();
    const elsewhere = await createUserWithWorkspace();
    await db.membership.create({ data: { organizationId: elsewhere.organization.id, userId: user.id, role: "MEMBER" } });
    const theirs = await db.client.create({ data: { userId: user.id, organizationId: elsewhere.organization.id, name: "Made by the person who leaves" } });
    const key = await db.apiKey.create({
      data: { organizationId: elsewhere.organization.id, createdById: user.id, name: "Key", prefix: `inv_live_${uid()}`, secretHash: uid(), scopes: ["invoices:read"] },
    });
    const { sessionVersion } = await db.user.findUniqueOrThrow({ where: { id: user.id } });

    expect(await codeOf(await remove("wrong"))).toEqual([403, "WRONG_PASSWORD"]);
    expect((await remove()).status).toBe(200);

    const row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row).toMatchObject({ name: null, password: null, emailVerifiedAt: null, activeOrganizationId: null, sessionVersion: sessionVersion + 1 });
    expect(row.email).toBe(`${user.id}@deleted.invalid`);
    expect(row.deletedAt).not.toBeNull();
    expect(await countsOf(organization.id)).toEqual(RECORDS_ONLY);
    expect(await db.membership.count({ where: { userId: user.id } })).toBe(0);
    // What they made for others stays, without the key they may still hold.
    expect(await db.client.findUnique({ where: { id: theirs.id } })).not.toBeNull();
    expect((await db.apiKey.findUniqueOrThrow({ where: { id: key.id } })).revokedAt).not.toBeNull();
    expect((await createUserWithPersonalWorkspace<{ id: string }>({ name: "Again", email: user.email, password: null })).id).not.toBe(user.id);
  });

  it("asks an owner to hand over workspaces that others use", async () => {
    const { user, organization } = await furnished();
    await createMember(organization.id, "VIEWER");
    expect(await codeOf(await remove())).toEqual([409, "OWNS_SHARED_WORKSPACES"]);
    expect(await db.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({ email: user.email, deletedAt: null });
    expect((await countsOf(organization.id)).quotes).toBe(1);
  });

  it("asks an account without a password for its address", async () => {
    const { user } = await createUserWithWorkspace();
    signInAs(user);
    expect(await codeOf(await remove("somebody@else.test"))).toEqual([400, "CONFIRMATION_MISMATCH"]);
    expect((await remove(` ${user.email.toUpperCase()} `)).status).toBe(200);
    signInAs(null);
    expect((await remove(user.email)).status).toBe(401);
  });
});

describe("LIFE-INT-04 exports", () => {
  it("puts every business record in one workbook, for managers of that workspace", async () => {
    const { organization, paid, draft } = await furnished();
    const get = () => workspaceExport(request(`/api/workspaces/${organization.id}/export`), routeParams({ id: organization.id }));
    const response = await get();
    expect(response.status).toBe(200);
    const sheets = await sheetsOf(response);
    expect(sheets.map(({ name, rows }) => [name, rows.length - 1])).toEqual([
      ["Invoices", 2],
      ["Invoice items", 2],
      ["Payments", 1],
      ["Credit notes", 0],
      ["Expenses", 1],
      ["Clients", 2],
      ["Quotes", 1],
      ["Recurring invoices", 1],
      ["Invoice templates", 1],
    ]);
    expect(sheets[0].rows.slice(1).map(([number]) => number)).toMatchObject([{ value: paid.number }, { value: draft.number }]);

    signInAs(await createMember(organization.id, "MEMBER"));
    expect((await get()).status).toBe(403);
    signInAs((await createUserWithWorkspace()).user);
    expect((await get()).status).toBe(404);
  });

  it("gives people their own data and nothing secret", async () => {
    const { user, organization } = await furnished();
    const response = await accountExport(request("/api/account/export"));
    const text = await response.text();
    expect(JSON.parse(text)).toMatchObject({ profile: { email: user.email }, workspaces: [{ id: organization.id, role: "OWNER" }], apiKeys: [{ name: "Key" }] });
    expect(text).not.toMatch(/password|secretHash|twoFactorSecret/);
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="account-export-\d{4}-\d{2}-\d{2}\.json"$/);
  });
});

describe("LIFE-INT-05 retention", () => {
  it("erases a closed workspace after its period, and nothing of the others", async () => {
    const old = await furnished();
    expect((await close(old.organization.id)).status).toBe(200);
    const recent = await furnished();
    expect((await close(recent.organization.id)).status).toBe(200);
    const inUse = await furnished();
    await db.organization.update({ where: { id: old.organization.id }, data: { closedAt: new Date(Date.now() - 3_651 * DAY_MS) } });

    const purge = (dryRun: boolean) => purgeClosedWorkspaces(db, { now: new Date(), dryRun, config: { ...readRetentionConfig({} as NodeJS.ProcessEnv), batchSize: 1 } });
    expect(await purge(true)).toEqual({ closedWorkspacesDeleted: 1 });
    expect(await purge(false)).toEqual({ closedWorkspacesDeleted: 1 });
    expect(await db.organization.findUnique({ where: { id: old.organization.id } })).toBeNull();
    expect(await db.invoice.findUnique({ where: { id: old.paid.id } })).toBeNull();
    expect(await db.client.findUnique({ where: { id: old.kept.id } })).toBeNull();
    expect(await countsOf(recent.organization.id)).toEqual(RECORDS_ONLY);
    expect(await countsOf(inUse.organization.id)).toMatchObject({ invoices: 2, clients: 2, quotes: 1, members: 1 });
  });
});
