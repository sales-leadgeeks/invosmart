// NOTE-INT-*: who is told about what, and the member's own list.
// @covers: /api/notifications, /api/notifications/unread, /api/notifications/preferences (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as list, PATCH as markRead } from "@/app/api/notifications/route";
import { GET as preferences, PUT as setPreferences } from "@/app/api/notifications/preferences/route";
import { GET as unread } from "@/app/api/notifications/unread/route";
import { publish } from "@/lib/events/publish";
import { markOverdueInvoices } from "@/lib/invoices";
import { recordPayment } from "@/lib/invoices/ledger";
import { settleInvoiceOnce } from "@/lib/payments/settlement";
import { clearRateLimiters } from "@/lib/rate-limit";

import { createInvoice, createMember, createUserWithWorkspace, DAY_MS, db, request, routeParams, signInAs, signOut, uid } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const team = async () => {
  const { user: owner, organization } = await createUserWithWorkspace();
  const member = await createMember(organization.id, "MEMBER");
  return { owner, member, organization, actor: { userId: owner.id, organizationId: organization.id, source: "app" } };
};
const invoiceOf = (owner: { id: string }, organizationId: string, extra: object = {}) =>
  createInvoice({ userId: owner.id, organizationId, status: "SENT", total: 500_000, client: "Acme", ...extra });
const rows = (organizationId: string) => db.notification.findMany({ where: { organizationId }, orderBy: { createdAt: "asc" } });

/** A client pays through a provider. */
const settle = async (invoice: { id: string }, amount = 500_000) => {
  const attempt = await db.paymentAttempt.create({
    data: { invoiceId: invoice.id, provider: "midtrans", providerOrderId: uid(), idempotencyKey: uid(), amount, currency: "IDR", status: "PENDING", expiresAt: new Date(Date.now() + DAY_MS) },
  });
  const gatewayPaymentId = uid();
  const run = () =>
    db.$transaction((tx) =>
      settleInvoiceOnce(tx, {
        attemptId: attempt.id,
        invoiceId: invoice.id,
        gatewayPaymentId,
        currency: "IDR",
        createPayment: () =>
          tx.payment.create({ data: { invoiceId: invoice.id, attemptId: attempt.id, paidAmount: amount, paidCurrency: "IDR", paidAt: new Date(), method: "qris", gatewayProvider: "midtrans", gatewayPaymentId } }),
      }),
    );
  return { run };
};

const get = async () => (await list(request("/api/notifications"), routeParams({}))).json();
const count = async () => (await (await unread(request("/api/notifications/unread"), routeParams({}))).json()).data.unread;
const patch = (body: object) => markRead(request("/api/notifications", { method: "PATCH", body }), routeParams({}));

beforeEach(() => clearRateLimiters());

describe("NOTE-INT-01 who hears about what", () => {
  it("tells everyone about an online payment once, and nobody about one that a member typed in", async () => {
    const { owner, organization, actor } = await team();
    const online = await invoiceOf(owner, organization.id);
    const payment = await settle(online);
    await payment.run();
    await payment.run();
    await recordPayment(db, actor, (await invoiceOf(owner, organization.id)).id, { amount: 1_000, paidAt: new Date(), method: "cash" });
    const stored = await rows(organization.id);
    expect(stored.map(({ type }) => type)).toEqual(["paymentReceived", "paymentReceived"]);
    expect(new Set(stored.map(({ userId }) => userId)).size).toBe(2);
    expect(stored[0]).toMatchObject({ href: `/app/invoices/${online.id}`, data: { client: "Acme", number: online.number, amount: 500_000, currency: "IDR" } });
  });

  it("asks someone to check money that arrives for a void or already paid invoice", async () => {
    const { owner, organization } = await team();
    const invoice = await invoiceOf(owner, organization.id, { status: "VOID" });
    const { run } = await settle(invoice);
    await run();
    await run();
    expect((await rows(organization.id)).map(({ type }) => type)).toEqual(["paymentReview", "paymentReview"]);
  });

  it("respects what a member switched off", async () => {
    const { owner, member, organization } = await team();
    signInAs(member);
    const put = (body: object) => setPreferences(request("/api/notifications/preferences", { method: "PUT", body }), routeParams({}));
    expect((await put({ muted: ["everything"] })).status).toBe(400);
    expect((await put({ muted: ["payments"] })).status).toBe(200);
    expect(await (await preferences(request("/api/notifications/preferences"), routeParams({}))).json()).toEqual({ data: { muted: ["payments"] } });
    await (await settle(await invoiceOf(owner, organization.id))).run();
    expect((await rows(organization.id)).map(({ userId }) => userId)).toEqual([owner.id]);
  });

  it("turns many overdue invoices into one notification", async () => {
    const { owner, organization } = await team();
    const past = { dueAt: new Date(Date.now() - DAY_MS) };
    for (let index = 0; index < 7; index += 1) await invoiceOf(owner, organization.id, past);
    const results = await Promise.all([1, 2].map(() => markOverdueInvoices(db, { organizationId: organization.id })));
    expect(results.reduce((sum, value) => sum + value, 0)).toBe(7);
    expect(await rows(organization.id)).toMatchObject([1, 2].map(() => ({ type: "invoicesOverdue", data: { count: 7 }, href: "/app/invoices?status=OVERDUE" })));
    expect(await db.invoiceEvent.count({ where: { type: "OVERDUE", invoice: { organizationId: organization.id } } })).toBe(7);
  });

  it("keeps notifications for managers from everyone else", async () => {
    const { owner, organization } = await team();
    await publish(db, organization.id, [{ id: uid(), notification: { type: "memberJoined", href: "/app", data: { name: "Rani" }, managersOnly: true } }]);
    expect((await rows(organization.id)).map(({ userId }) => userId)).toEqual([owner.id]);
  });
});

describe("NOTE-INT-02 the member's list", () => {
  it("counts, marks one and all as read, and never shows or changes another member's", async () => {
    const { owner, member, organization } = await team();
    for (let index = 0; index < 3; index += 1) {
      await publish(db, organization.id, [{ id: uid(), notification: { type: "quoteAccepted", href: "/app/quotes", data: { number: `QUO-${index}` } } }]);
    }
    signInAs(member);
    const foreign = (await get()).data[0].id;
    signInAs(owner);
    const { data } = await get();
    expect(data).toHaveLength(3);
    expect(await count()).toBe(3);
    await patch({ id: data[0].id });
    await patch({ id: foreign });
    expect(await count()).toBe(2);
    expect((await patch({ id: data[0].id, all: true })).status).toBe(400);
    expect(await (await patch({ all: true })).json()).toEqual({ data: { unread: 0 } });
    signInAs(member);
    expect(await count()).toBe(3);
    signInAs((await createUserWithWorkspace()).user);
    expect((await get()).data).toEqual([]);
    signOut();
    expect((await list(request("/api/notifications"), routeParams({}))).status).toBe(401);
  });

  it("pages through a long list without gaps", async () => {
    const { owner, organization } = await team();
    await publish(db, organization.id, Array.from({ length: 25 }, (_, index) => ({ id: uid(), notification: { type: "quoteAccepted" as const, href: "/app", data: { number: String(index) } } })));
    signInAs(owner);
    const first = await get();
    const second = await (await list(request(`/api/notifications?before=${first.nextCursor}`), routeParams({}))).json();
    expect([first.data.length, second.data.length, second.nextCursor]).toEqual([20, 5, null]);
    expect(new Set([...first.data, ...second.data].map(({ id }: { id: string }) => id)).size).toBe(25);
  });
});
