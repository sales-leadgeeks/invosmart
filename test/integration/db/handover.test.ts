// HAND-INT-01: what someone set up ends with their right to manage the workspace,
// or passes to the owner.
// HAND-INT-02: what the release before this one wrote while both ran.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as createRecurringRoute } from "@/app/api/invoices/recurring/route";
import { DELETE as removeAccount } from "@/app/api/account/route";
import { GET as v1Invoices } from "@/app/api/v1/invoices/route";
import { DELETE as removeMember, PATCH as changeRole } from "@/app/api/workspaces/[id]/members/[membershipId]/route";
import { POST as invite } from "@/app/api/workspaces/[id]/invitations/route";
import { POST as acceptInvitation } from "@/app/api/workspace-invitations/[token]/accept/route";
import { createApiKeyCredentials } from "@/lib/api-keys";
import { hash } from "@/lib/hash";
import { issuerOf } from "@/lib/invoices/issuer";
import { createCreditNote } from "@/lib/invoices/ledger";
import { balanceInvoice, findUnbalanced } from "@/lib/invoices/reconcile";
import { createInvoice } from "@/lib/invoices/service";
import { clearRateLimiters } from "@/lib/rate-limit";
import { updateRecurring } from "@/lib/recurring/service";
import { createEndpoint, updateEndpoint } from "@/lib/webhooks/service";

import { createMember, createUser, createUserWithWorkspace, db, request, routeParams, signInAs, type TestUser } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
vi.mock("@/lib/after-response", () => ({ afterResponse: vi.fn() }));

beforeEach(() => clearRateLimiters());
afterEach(() => vi.unstubAllEnvs());

const PASSWORD = "a long enough password";
const content = { client: "Kopi Tiga", currency: "IDR", items: [{ name: "Design", qty: 1, price: 100_000 }], taxes: [] };
const actorOf = (organizationId: string, { id }: TestUser) => ({ organizationId, userId: id, source: "app" });
const membershipOf = (organizationId: string, { id }: TestUser) => db.membership.findFirstOrThrow({ where: { organizationId, userId: id } });

const apiKeyOf = async (organizationId: string, creator: TestUser) => {
  const { token, prefix, secretHash } = createApiKeyCredentials();
  await db.apiKey.create({ data: { organizationId, createdById: creator.id, name: "Key", prefix, secretHash, scopes: ["invoices:read"] } });
  return async () => (await v1Invoices(request("/api/v1/invoices", { headers: { authorization: `Bearer ${token}` } }), routeParams({}))).status;
};

describe("HAND-INT-01 someone who may no longer manage the workspace", () => {
  /** An admin with a key, an invitation for a second address of theirs, a webhook and a schedule. */
  const setUp = async () => {
    const { user: owner, organization } = await createUserWithWorkspace();
    const id = organization.id;
    const admin = await createMember(id, "ADMIN");
    const second = await createUser();
    signInAs(admin);
    const invited = await invite(request(`/api/workspaces/${id}/invitations`, { method: "POST", body: { email: second.email, role: "MEMBER" } }), routeParams({ id }));
    const { token } = (await invited.json()).data as { token: string };
    const { endpoint } = await createEndpoint(db, actorOf(id, admin), { url: "https://hooks.example.com/theirs", description: null, events: ["invoice.paid"], enabled: true });
    const kept = await createEndpoint(db, actorOf(id, owner), { url: "https://hooks.example.com/ours", description: null, events: ["invoice.paid"], enabled: true });
    const client = await db.client.create({ data: { organizationId: id, userId: owner.id, name: "Kopi Tiga" } });
    const created = await createRecurringRoute(request("/api/invoices/recurring", { method: "POST", body: { ...content, client: client.name, clientId: client.id, frequency: "monthly", startOn: "2099-01-01" } }), routeParams({}));
    expect(created.status).toBe(201);
    const schedule = await db.recurringInvoice.findFirstOrThrow({ where: { organizationId: id } });
    expect(schedule.userId).toBe(admin.id);
    const join = async () => {
      signInAs(second);
      return (await acceptInvitation(request(`/api/workspace-invitations/${token}/accept`, { method: "POST" }), routeParams({ token }))).status;
    };
    const webhooks = async () => Object.fromEntries((await db.webhookEndpoint.findMany({ where: { organizationId: id } })).map((row) => [row.id, [row.enabled, row.disabledReason]]));
    return { id, owner, admin, readWithKey: await apiKeyOf(id, admin), join, webhooks, theirs: endpoint.id, ours: kept.endpoint.id, schedule };
  };

  it.each(["removed", "demoted"] as const)("%s: keys, invitations and webhooks of theirs stop, those of others go on", async (how) => {
    const { id, owner, admin, readWithKey, join, webhooks, theirs, ours, schedule } = await setUp();
    expect(await readWithKey()).toBe(200);
    signInAs(owner);
    const membershipId = (await membershipOf(id, admin)).id;
    const path = `/api/workspaces/${id}/members/${membershipId}`;
    const response = how === "removed"
      ? await removeMember(request(path, { method: "DELETE" }), routeParams({ id, membershipId }))
      : await changeRole(request(path, { method: "PATCH", body: { role: "MEMBER" } }), routeParams({ id, membershipId }));
    expect(response.ok).toBe(true);
    expect(await readWithKey()).toBe(401);
    expect(await join()).toBe(410);
    expect(await webhooks()).toEqual({ [theirs]: [false, "creator_left"], [ours]: [true, null] });
    expect(await db.notification.count({ where: { userId: owner.id, type: "webhookDisabled" } })).toBe(1);
    // The schedule goes on in the owner's name once its creator is gone.
    expect((await db.recurringInvoice.findUniqueOrThrow({ where: { id: schedule.id } })).userId).toBe(how === "removed" ? owner.id : admin.id);

    // Whoever turns it on again answers for it.
    await updateEndpoint(db, actorOf(id, owner), theirs, { url: "https://hooks.example.com/theirs", description: null, events: ["invoice.paid"], enabled: true });
    expect(await db.webhookEndpoint.findUniqueOrThrow({ where: { id: theirs } })).toMatchObject({ enabled: true, disabledReason: null, createdById: owner.id });
  });

  it("a key does not work without the membership, however it was lost", async () => {
    const { user: owner, organization } = await createUserWithWorkspace();
    const admin = await createMember(organization.id, "ADMIN");
    const read = await apiKeyOf(organization.id, admin);
    // What the previous release did: only the membership changed.
    await db.membership.update({ where: { id: (await membershipOf(organization.id, admin)).id }, data: { role: "VIEWER" } });
    expect(await read()).toBe(401);
    await db.membership.delete({ where: { id: (await membershipOf(organization.id, admin)).id } });
    expect(await read()).toBe(401);
    expect(await (await apiKeyOf(organization.id, owner))()).toBe(200);
  });

  it("someone who deletes their account leaves the schedules to the owner, and no placeholder on documents", async () => {
    const { id, owner, admin, webhooks, theirs, schedule } = await setUp();
    const invoice = await createInvoice(db, actorOf(id, admin), { ...content, dueAt: null, status: "SENT" });
    await db.user.update({ where: { id: admin.id }, data: { password: await hash(PASSWORD) } });
    signInAs(admin);
    expect((await removeAccount(request("/api/account", { method: "DELETE", body: { confirm: PASSWORD } }))).status).toBe(200);
    expect((await db.recurringInvoice.findUniqueOrThrow({ where: { id: schedule.id } })).userId).toBe(owner.id);
    expect((await webhooks())[theirs]).toEqual([false, "creator_left"]);
    const document = await db.invoice.findUniqueOrThrow({ where: { id: invoice.id }, include: { user: true, organization: true, client_rel: true } });
    expect(document.user.email).toContain("deleted.invalid");
    expect(issuerOf(document).email).toBeNull();
  });

  it("whoever changes a schedule answers for it", async () => {
    const { id, owner, schedule } = await setUp();
    await updateRecurring(db, actorOf(id, owner), schedule.id, { ...content, frequency: "monthly", startOn: "2099-01-01", autoSend: false });
    expect((await db.recurringInvoice.findUniqueOrThrow({ where: { id: schedule.id } })).userId).toBe(owner.id);
  });
});

describe("HAND-INT-02 what the previous release wrote during a deploy", () => {
  it("goes on after numbers that the counter does not know", async () => {
    const { user, organization } = await createUserWithWorkspace();
    const actor = actorOf(organization.id, user);
    const first = await createInvoice(db, actor, { ...content, dueAt: null });
    const month = first.number.slice(0, -3);
    // "count + 1", without touching the counter.
    for (const number of [`${month}002`, `${month}003`]) await db.invoice.create({ data: { number, client: "Old", issuedAt: new Date(), items: [], subtotal: 0, tax: 0, total: 0, userId: user.id, organizationId: organization.id } });
    const next = await Promise.all([1, 2].map(() => createInvoice(db, actor, { ...content, dueAt: null })));
    expect(next.map(({ number }) => number).sort()).toEqual([`${month}004`, `${month}005`]);
  });

  it("records money that was only a status or only a payment, once", async () => {
    const { user, organization } = await createUserWithWorkspace();
    const actor = actorOf(organization.id, user);
    const issue = () => createInvoice(db, actor, { ...content, dueAt: null, status: "SENT" });
    const [marked, webhook, open] = [await issue(), await issue(), await issue()];
    const paidAt = new Date("2026-12-20T03:00:00Z");
    await db.invoice.update({ where: { id: marked.id }, data: { status: "PAID", paidAt } });
    await db.invoice.update({ where: { id: webhook.id }, data: { status: "PAID", paidAt } });
    await db.payment.create({ data: { invoiceId: webhook.id, paidAmount: 100_000, paidCurrency: "IDR", paidAt, method: "bank_transfer", gatewayProvider: "midtrans", gatewayPaymentId: `tx-${webhook.id}` } });

    const mine = async () => (await findUnbalanced(db)).filter((id) => [marked.id, webhook.id, open.id].includes(id)).sort();
    expect(await mine()).toEqual([marked.id, webhook.id].sort());
    for (const id of await mine()) await Promise.all([balanceInvoice(db, id), balanceInvoice(db, id)]);
    expect(await mine()).toEqual([]);
    for (const id of [marked.id, webhook.id]) {
      expect(await db.invoice.findUniqueOrThrow({ where: { id }, include: { payments: true } })).toMatchObject({ status: "PAID", paid: 100_000, paidAt, payments: [{ paidAmount: 100_000, paidAt }] });
    }
    // Without the repair a small credit would have opened the invoice again.
    await createCreditNote(db, actor, marked.id, { amount: 1_000, reason: "Rounding" });
    expect((await db.invoice.findUniqueOrThrow({ where: { id: marked.id } })).status).toBe("PAID");
  });
});
