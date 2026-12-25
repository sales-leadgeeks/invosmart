// PAY-INT-01 (settlement replay), PAY-INT-02 ("competing-webhooks"), PAY-INT-03
// (refunds, cancellations and disputes at Midtrans), PAY-INT-04 (the invoice changed)
// PAY-INT-05 (checkouts from before payment attempts, and what is refused) and
// PAY-INT-06 (starting a checkout).
// Webhooks are forged with the providers' real signature algorithms and the
// e2e secrets, and posted to the route handlers in-process.
// @covers: /api/payments/midtrans/notification, /api/payments/stripe/webhook, /api/payments/midtrans/create, /api/payments/stripe/create-session (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { afterEach, describe, expect, it, vi } from "vitest";

import { POST as midtransNotification } from "@/app/api/payments/midtrans/notification/route";
import { POST as midtransCheckout } from "@/app/api/payments/midtrans/create/route";
import { POST as stripeCheckout } from "@/app/api/payments/stripe/create-session/route";
import { POST as stripeWebhook } from "@/app/api/payments/stripe/webhook/route";
import { POST as shareCheckout } from "@/app/api/share/checkout/route";
import { createInvoiceShareToken } from "@/lib/invoice-delivery";
import { recordPayment } from "@/lib/invoices/ledger";
import { deleteInvoice } from "@/lib/invoices/service";
import { toStripeAmount } from "@/lib/payments/money";
import { signMidtrans, signStripe } from "../../e2e/support/webhooks";

import { createInvoice, createMember, createUserWithWorkspace, db, forceStubStatus, request, resetStub, routeParams, signInAs, stubRequests, uid, waitFor } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

afterEach(() => vi.unstubAllEnvs());

const TOTAL = 150_000;

async function paymentInvoice() {
  const { user, organization } = await createUserWithWorkspace();
  const invoice = await createInvoice({ userId: user.id, organizationId: organization.id, total: TOTAL, currency: "IDR" });
  return { user, organization, invoice };
}

// Same shape as app/api/payments/midtrans/create/route.ts before the Snap call.
async function midtransAttempt(invoiceId: string) {
  const id = crypto.randomUUID();
  return db.paymentAttempt.create({
    data: {
      id,
      invoiceId,
      provider: "midtrans",
      idempotencyKey: `midtrans:invoice:${invoiceId}:retry:${uid()}`,
      providerOrderId: `invo_${id}`,
      amount: TOTAL,
      currency: "IDR",
      status: "PENDING",
      expiresAt: new Date(Date.now() + 30 * 60_000),
      metadata: { source: "midtrans_checkout" },
    },
  });
}

// Same shape as app/api/payments/stripe/create-session/route.ts after the session is created.
async function stripeAttempt(invoiceId: string) {
  const id = crypto.randomUUID();
  return db.paymentAttempt.create({
    data: {
      id,
      invoiceId,
      provider: "stripe",
      idempotencyKey: `stripe:invoice:${invoiceId}:retry:${uid()}`,
      providerOrderId: `invo_${id}`,
      providerSessionId: `cs_test_${uid()}`,
      amount: TOTAL,
      currency: "IDR",
      status: "PENDING",
      expiresAt: new Date(Date.now() + 30 * 60_000),
      metadata: { source: "stripe_checkout" },
    },
  });
}

function midtransNotificationBody(
  orderId: string,
  transactionId: string,
  status: "pending" | "settlement",
) {
  const statusCode = status === "settlement" ? "200" : "201";
  const grossAmount = `${TOTAL}.00`;
  return {
    order_id: orderId,
    status_code: statusCode,
    gross_amount: grossAmount,
    currency: "IDR",
    transaction_id: transactionId,
    transaction_status: status,
    transaction_time: "2026-10-01 10:00:00",
    ...(status === "settlement" ? { settlement_time: "2026-10-01 10:05:00" } : {}),
    fraud_status: "accept",
    payment_type: "bank_transfer",
    signature_key: signMidtrans({ orderId, statusCode, grossAmount }),
  };
}

const postMidtrans = (body: unknown) =>
  midtransNotification(request("/api/payments/midtrans/notification", { method: "POST", body }));

function stripeEvent(
  attempt: { id: string; invoiceId: string; providerSessionId: string | null; providerOrderId: string | null },
  { eventId = `evt_${uid()}`, type = "checkout.session.completed", paymentIntent }: { eventId?: string; type?: string; paymentIntent: string },
) {
  return JSON.stringify({
    id: eventId,
    object: "event",
    api_version: "2025-02-24.acacia",
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    type,
    data: {
      object: {
        id: attempt.providerSessionId,
        object: "checkout.session",
        mode: "payment",
        status: "complete",
        payment_status: "paid",
        // Stripe minor units: IDR is two-decimal on Stripe (x100).
        amount_total: toStripeAmount(TOTAL, "IDR"),
        currency: "idr",
        payment_intent: paymentIntent,
        client_reference_id: attempt.providerOrderId,
        metadata: { invoiceId: attempt.invoiceId, attemptId: attempt.id, orderId: attempt.providerOrderId },
      },
    },
  });
}

const postStripe = (payload: string) =>
  stripeWebhook(
    request("/api/payments/stripe/webhook", {
      method: "POST",
      body: payload,
      headers: { "stripe-signature": signStripe(payload), "content-type": "application/json" },
    }),
  );

async function ledger(invoiceId: string) {
  const [invoice, attempts, payments, events] = await Promise.all([
    db.invoice.findUniqueOrThrow({ where: { id: invoiceId } }),
    db.paymentAttempt.findMany({ where: { invoiceId }, orderBy: { createdAt: "asc" } }),
    db.payment.findMany({ where: { invoiceId } }),
    db.paymentEvent.findMany({ where: { attempt: { invoiceId } }, orderBy: { createdAt: "asc" } }),
  ]);
  return { invoice, attempts, payments, events };
}

// Fire-and-forget payment audit entries are awaited so no write is in flight
// when the next scenario starts.
const paymentAudits = (invoiceId: string, count: number) =>
  waitFor(async () => {
    const n = await db.auditLog.count({ where: { entityId: invoiceId, action: "INVOICE_UPDATE" } });
    return n >= count ? n : null;
  });

// JRN-01b: every webhook audit row belongs to the invoice's workspace, so the
// workspace-scoped audit API (filtered by tenantId) lists it.
async function expectAuditsInWorkspace(invoiceId: string, organizationId: string, events: string[]) {
  const rows = await db.auditLog.findMany({ where: { entityId: invoiceId, action: "INVOICE_UPDATE" } });
  expect(rows.map((row) => (row.details as { event?: string } | null)?.event).sort()).toEqual([...events].sort());
  expect(rows.every((row) => row.tenantId === organizationId)).toBe(true);
}

describe("PAY-INT-01 settlement replay", () => {
  it("Midtrans: three identical settlements record one event per distinct notification and one transition", async () => {
    const { invoice, organization } = await paymentInvoice();
    const attempt = await midtransAttempt(invoice.id);
    const transactionId = `mid-tx-${uid()}`;

    const pending = await postMidtrans(midtransNotificationBody(attempt.providerOrderId!, transactionId, "pending"));
    expect(pending.status).toBe(200);

    const settlement = midtransNotificationBody(attempt.providerOrderId!, transactionId, "settlement");
    const first = await postMidtrans(settlement);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ received: true, duplicate: false, status: "SETTLED" });
    const afterFirst = await ledger(invoice.id);

    for (let i = 0; i < 2; i += 1) {
      const replay = await postMidtrans(settlement);
      expect(replay.status).toBe(200);
      expect(await replay.json()).toMatchObject({ received: true, duplicate: true });
    }

    const after = await ledger(invoice.id);
    // One PaymentEvent per distinct provider event: pending + settlement.
    expect(after.events.map((e) => e.status)).toEqual(["PENDING", "SETTLED"]);
    expect(new Set(after.events.map((e) => e.providerEventId)).size).toBe(2);
    // One status transition: PENDING -> SETTLED, applied once.
    expect(after.attempts).toHaveLength(1);
    expect(after.attempts[0].status).toBe("SETTLED");
    expect(after.attempts[0].updatedAt.getTime()).toBe(afterFirst.attempts[0].updatedAt.getTime());
    expect(after.payments).toHaveLength(1);
    expect(after.payments[0].gatewayPaymentId).toBe(transactionId);
    expect(after.invoice.status).toBe("PAID");
    expect(after.invoice.paidAt?.getTime()).toBe(afterFirst.invoice.paidAt?.getTime());
    expect(after.invoice.updatedAt.getTime()).toBe(afterFirst.invoice.updatedAt.getTime());
    await paymentAudits(invoice.id, 1);
    await expectAuditsInWorkspace(invoice.id, organization.id, ["PAYMENT_RECEIVED"]);
  });

  it("Stripe: the same event replayed three times (sequentially and concurrently) is recorded once", async () => {
    const { invoice, organization } = await paymentInvoice();
    const attempt = await stripeAttempt(invoice.id);
    const paymentIntent = `pi_${uid()}`;
    const payload = stripeEvent(attempt, { paymentIntent });

    const first = await postStripe(payload);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ received: true, duplicate: false, status: "SETTLED" });
    const afterFirst = await ledger(invoice.id);

    const replays = await Promise.all([postStripe(payload), postStripe(payload)]);
    for (const replay of replays) {
      expect(replay.status).toBe(200);
      expect(await replay.json()).toMatchObject({ received: true, duplicate: true });
    }

    const after = await ledger(invoice.id);
    expect(after.events).toHaveLength(1);
    expect(after.events[0]).toMatchObject({ provider: "stripe", status: "SETTLED" });
    expect(after.attempts[0].status).toBe("SETTLED");
    expect(after.attempts[0].updatedAt.getTime()).toBe(afterFirst.attempts[0].updatedAt.getTime());
    expect(after.payments).toHaveLength(1);
    expect(after.invoice.status).toBe("PAID");
    expect(after.invoice.paidAt?.getTime()).toBe(afterFirst.invoice.paidAt?.getTime());

    // A distinct provider event for the same settlement is recorded, but it
    // is not a second transition and creates no second payment.
    const distinct = await postStripe(stripeEvent(attempt, { type: "checkout.session.async_payment_succeeded", paymentIntent }));
    expect(distinct.status).toBe(200);
    expect(await distinct.json()).toMatchObject({ duplicate: false, status: "SETTLED" });
    const final = await ledger(invoice.id);
    expect(final.events).toHaveLength(2);
    expect(final.attempts[0].status).toBe("SETTLED");
    expect(final.payments).toHaveLength(1);
    await paymentAudits(invoice.id, 2);
    await expectAuditsInWorkspace(invoice.id, organization.id, ["PAYMENT_RECEIVED", "PAYMENT_RECEIVED"]);
  });
});

describe("PAY-INT-02 competing-webhooks", () => {
  async function race() {
    const { invoice } = await paymentInvoice();
    const stripe = await stripeAttempt(invoice.id);
    const midtrans = await midtransAttempt(invoice.id);
    const [stripeRes, midtransRes] = await Promise.all([
      postStripe(stripeEvent(stripe, { paymentIntent: `pi_${uid()}` })),
      postMidtrans(midtransNotificationBody(midtrans.providerOrderId!, `mid-tx-${uid()}`, "settlement")),
    ]);
    const result = await ledger(invoice.id);
    await waitFor(async () => (await db.auditLog.count({ where: { entityId: invoice.id } })) >= 1);
    return { stripeRes, midtransRes, ...result };
  }

  // Each webhook locks its PaymentAttempt and the first settlement claims the
  // invoice (lib/payments/settlement.ts). The losing provider's attempt stays
  // SETTLED (the provider did capture the money) but creates no Payment and
  // carries metadata.duplicateSettlement { reason: "invoice_already_settled",
  // refundRequired: true }. Both webhooks are acknowledged with 200.
  it("settles the invoice once: one Payment, one attempt flagged metadata.duplicateSettlement (refundRequired)", async () => {
    const assertSingleSettlement = async (r: Awaited<ReturnType<typeof race>>) => {
      expect(r.stripeRes.status).toBe(200);
      expect(r.midtransRes.status).toBe(200);
      expect(r.invoice.status).toBe("PAID");
      expect(r.payments).toHaveLength(1);
      expect(r.attempts.filter((a) => a.status === "SETTLED")).toHaveLength(2);
      const flagged = r.attempts.filter(
        (a) => (a.metadata as Record<string, unknown> | null)?.duplicateSettlement,
      );
      expect(flagged).toHaveLength(1);
      expect((flagged[0].metadata as Record<string, any>).duplicateSettlement).toMatchObject({
        reason: "invoice_already_settled",
        refundRequired: true,
      });
    };
    await assertSingleSettlement(await race());

    // Sequential: Stripe settles first, Midtrans arrives afterwards.
    const { invoice, organization } = await paymentInvoice();
    const stripe = await stripeAttempt(invoice.id);
    const midtrans = await midtransAttempt(invoice.id);
    const stripeRes = await postStripe(stripeEvent(stripe, { paymentIntent: `pi_${uid()}` }));
    const midtransRes = await postMidtrans(
      midtransNotificationBody(midtrans.providerOrderId!, `mid-tx-${uid()}`, "settlement"),
    );
    await assertSingleSettlement({ stripeRes, midtransRes, ...(await ledger(invoice.id)) } as any);
    // The settlement and the duplicate-settlement (refund required) rows are both tenanted.
    await paymentAudits(invoice.id, 2);
    await expectAuditsInWorkspace(invoice.id, organization.id, ["PAYMENT_RECEIVED", "DUPLICATE_PAYMENT_REFUND_REQUIRED"]);
  });
});

/** One signed Midtrans notification about the payment of `attempt`. */
const notify = (attempt: { providerOrderId: string | null }, transactionId: string, status: string, fields: Record<string, unknown> = {}, statusCode = "200") => {
  const orderId = attempt.providerOrderId!;
  const grossAmount = `${TOTAL}.00`;
  return postMidtrans({
    order_id: orderId,
    status_code: statusCode,
    gross_amount: grossAmount,
    currency: "IDR",
    transaction_id: transactionId,
    transaction_status: status,
    transaction_time: "2026-12-31 18:00:00",
    fraud_status: "accept",
    payment_type: "credit_card",
    signature_key: signMidtrans({ orderId, statusCode, grossAmount }),
    ...fields,
  });
};

const midtransPayment = async () => {
  const context = await paymentInvoice();
  const attempt = await midtransAttempt(context.invoice.id);
  return { ...context, attempt, transactionId: `mid-tx-${uid()}` };
};

describe("PAY-INT-03 what Midtrans reports after a payment", () => {
  it("reads its times as Jakarta time", async () => {
    const { invoice, attempt, transactionId } = await midtransPayment();
    expect((await notify(attempt, transactionId, "settlement", { settlement_time: "2026-12-31 23:30:00" })).status).toBe(200);
    expect((await ledger(invoice.id)).payments[0].paidAt.toISOString()).toBe("2026-12-31T16:30:00.000Z");
  });

  it("takes the refunded total from each notification instead of adding it up", async () => {
    const { invoice, attempt, transactionId } = await midtransPayment();
    await notify(attempt, transactionId, "settlement");
    const refunds = [{ refund_chargeback_id: 1, refund_amount: "5000.00" }];
    await notify(attempt, transactionId, "partial_refund", { refund_amount: "5000.00", refunds });
    // Sent again once the bank confirms the same refund.
    await notify(attempt, transactionId, "partial_refund", { refund_amount: "5000.00", refunds: [{ ...refunds[0], bank_confirmed_at: "2027-01-02 09:00:00" }] });
    expect((await ledger(invoice.id)).payments[0].refundedAmount).toBe(5_000);

    await notify(attempt, transactionId, "partial_refund", { refund_amount: "12000.00", refunds: [...refunds, { refund_chargeback_id: 2, refund_amount: "7000.00" }] });
    const after = await ledger(invoice.id);
    expect(after.payments[0].refundedAmount).toBe(12_000);
    expect(after.invoice.status).toBe("PAID");

    // Without the list, the amount beside it is the total as well.
    await notify(attempt, transactionId, "partial_refund", { refund_amount: "20000.00" });
    expect((await ledger(invoice.id)).payments[0].refundedAmount).toBe(20_000);
    await notify(attempt, transactionId, "refund", { refund_amount: `${TOTAL}.00` });
    expect((await ledger(invoice.id)).invoice).toMatchObject({ status: "UNPAID", paid: 0 });
  });

  it("takes a card payment back that was cancelled before it settled", async () => {
    const { invoice, attempt, transactionId } = await midtransPayment();
    await notify(attempt, transactionId, "capture");
    expect((await ledger(invoice.id)).invoice.status).toBe("PAID");
    // Another payment page for the same order was closed: nothing happened to this one.
    await notify(attempt, `mid-tx-${uid()}`, "cancel");
    expect((await ledger(invoice.id)).invoice.status).toBe("PAID");

    await notify(attempt, transactionId, "cancel");
    const after = await ledger(invoice.id);
    expect(after.invoice).toMatchObject({ status: "UNPAID", paid: 0 });
    expect(after.payments).toMatchObject([{ refundedAmount: TOTAL }]);
    expect(after.attempts[0].status).toBe("REFUNDED");
  });

  it("does not settle on a status code that says the money has not moved", async () => {
    const { invoice, attempt, transactionId } = await midtransPayment();
    expect(await (await notify(attempt, transactionId, "settlement", {}, "201")).json()).toMatchObject({ ignored: true });
    expect((await ledger(invoice.id)).invoice.status).toBe("SENT");
  });

  it("asks a person to look when a card payment is disputed", async () => {
    const { user, invoice, attempt, transactionId } = await midtransPayment();
    await notify(attempt, transactionId, "settlement");
    await notify(attempt, transactionId, "chargeback");
    await notify(attempt, transactionId, "chargeback");
    expect(await db.notification.findMany({ where: { userId: user.id, type: "paymentDisputed" } })).toMatchObject([{ data: { number: invoice.number } }]);
    expect((await ledger(invoice.id)).invoice.status).toBe("PAID");
  });

  it("does the same for a Stripe dispute", async () => {
    const { user, invoice } = await paymentInvoice();
    const attempt = await stripeAttempt(invoice.id);
    const paymentIntent = `pi_${uid()}`;
    await postStripe(stripeEvent(attempt, { paymentIntent }));
    const dispute = JSON.stringify({
      id: `evt_${uid()}`,
      object: "event",
      type: "charge.dispute.created",
      data: { object: { id: `dp_${uid()}`, object: "dispute", payment_intent: paymentIntent } },
    });
    expect((await postStripe(dispute)).status).toBe(200);
    expect(await db.notification.count({ where: { userId: user.id, type: "paymentDisputed" } })).toBe(1);
  });
});

describe("PAY-INT-04 an invoice that changed while the client was paying", () => {
  it("records nothing in another currency and asks for a refund", async () => {
    const { user, invoice } = await paymentInvoice();
    const attempt = await stripeAttempt(invoice.id);
    await db.invoice.update({ where: { id: invoice.id }, data: { currency: "USD", total: 100_000 } });
    expect((await postStripe(stripeEvent(attempt, { paymentIntent: `pi_${uid()}` }))).status).toBe(200);
    const after = await ledger(invoice.id);
    expect(after.payments).toEqual([]);
    expect(after.invoice).toMatchObject({ status: "SENT", paid: 0 });
    expect(after.attempts[0].metadata).toMatchObject({ duplicateSettlement: { reason: "currency_changed", refundRequired: true } });
    expect(await db.notification.count({ where: { userId: user.id, type: "paymentReview" } })).toBe(1);
  });

  it("records the money and tells the team when it is more than was still owed", async () => {
    const { user, organization, invoice } = await paymentInvoice();
    const attempt = await stripeAttempt(invoice.id);
    await recordPayment(db, { userId: user.id, organizationId: organization.id, source: "app" }, invoice.id, { amount: 50_000, paidAt: new Date(), method: "cash" });
    await postStripe(stripeEvent(attempt, { paymentIntent: `pi_${uid()}` }));
    expect((await ledger(invoice.id)).invoice).toMatchObject({ status: "PAID", paid: TOTAL + 50_000 });
    expect(await db.notification.count({ where: { userId: user.id, type: "paymentReview" } })).toBe(1);
  });

  it("is not deleted through the API while a payment page is open", async () => {
    const { user, organization, invoice } = await paymentInvoice();
    await stripeAttempt(invoice.id);
    await expect(deleteInvoice(db, { userId: user.id, organizationId: organization.id, source: "api-v1" }, invoice.id)).rejects.toMatchObject({ code: "INVOICE_HAS_PAYMENTS", status: 409 });
  });
});

describe("PAY-INT-05 checkouts from before payment attempts, and what is refused", () => {
  afterEach(() => vi.restoreAllMocks());

  const answer = async (response: Response) => [response.status, (await response.json()).error];

  it("Midtrans: settles an order whose number still names the invoice, once", async () => {
    const { invoice } = await paymentInvoice();
    const body = midtransNotificationBody(`${invoice.id}-1700000000000`, `mid-tx-${uid()}`, "settlement");
    expect(await (await postMidtrans(body)).json()).toMatchObject({ duplicate: false, status: "SETTLED" });
    expect(await (await postMidtrans(body)).json()).toMatchObject({ duplicate: true });
    const { attempts, payments, invoice: paid } = await ledger(invoice.id);
    expect(attempts).toMatchObject([{ idempotencyKey: `legacy:${body.order_id}`, amount: TOTAL, status: "SETTLED" }]);
    expect(payments).toHaveLength(1);
    expect(paid.status).toBe("PAID");
  });

  it("Stripe: settles a session that only names the invoice, once", async () => {
    const { invoice } = await paymentInvoice();
    const session = { id: "", invoiceId: invoice.id, providerSessionId: `cs_test_${uid()}`, providerOrderId: null };
    const payload = stripeEvent(session, { paymentIntent: `pi_${uid()}` }).replace('"attemptId":"",', "");
    expect(await (await postStripe(payload)).json()).toMatchObject({ duplicate: false, status: "SETTLED" });
    expect(await (await postStripe(payload)).json()).toMatchObject({ duplicate: true });
    const { attempts, payments } = await ledger(invoice.id);
    expect(attempts).toMatchObject([{ providerSessionId: session.providerSessionId, status: "SETTLED" }]);
    expect(payments).toHaveLength(1);
  });

  it("Midtrans: refuses what it cannot read, trust or place", async () => {
    const { invoice } = await paymentInvoice();
    const attempt = await midtransAttempt(invoice.id);
    const good = midtransNotificationBody(attempt.providerOrderId!, `mid-tx-${uid()}`, "settlement");
    const broken = midtransNotification(new Request("http://localhost/api/payments/midtrans/notification", { method: "POST", body: "{" }));
    expect(await answer(await broken)).toEqual([400, "Invalid notification payload"]);
    expect(await answer(await postMidtrans({ ...good, signature_key: undefined }))).toEqual([400, "Invalid notification payload"]);
    expect(await answer(await postMidtrans({ ...good, signature_key: "0".repeat(128) }))).toEqual([403, "Invalid signature"]);
    expect(await answer(await postMidtrans({ ...good, transaction_id: "" }))).toEqual([400, "Missing provider event id"]);
    expect(await answer(await postMidtrans(midtransNotificationBody("unknown", "tx", "settlement")))).toEqual([404, "Payment attempt not found"]);
    expect((await ledger(invoice.id)).events).toHaveLength(0);
  });

  it("Midtrans: refuses a refund before the payment, and a second transaction for one order", async () => {
    const { invoice } = await paymentInvoice();
    const attempt = await midtransAttempt(invoice.id);
    const transactionId = `mid-tx-${uid()}`;
    const settlement = midtransNotificationBody(attempt.providerOrderId!, transactionId, "settlement");
    // A payment that settled, but whose row is missing: nothing to refund from.
    await db.paymentAttempt.update({ where: { id: attempt.id }, data: { status: "SETTLED", providerPaymentId: transactionId } });
    expect(await answer(await postMidtrans({ ...settlement, transaction_status: "refund", refund_amount: `${TOTAL}.00` }))).toEqual([409, "Refund received before settlement"]);

    await db.paymentAttempt.update({ where: { id: attempt.id }, data: { status: "PENDING" } });
    expect((await postMidtrans(settlement)).status).toBe(200);
    expect(await answer(await postMidtrans(midtransNotificationBody(attempt.providerOrderId!, "another-tx", "settlement")))).toEqual([409, "Payment attempt is linked to another provider payment"]);
    const { payments, invoice: paid } = await ledger(invoice.id);
    expect([payments.length, paid.status]).toEqual([1, "PAID"]);
  });

  it("Stripe: refuses a wrong signature, an unknown payment and another invoice", async () => {
    const { invoice } = await paymentInvoice();
    const other = await paymentInvoice();
    const attempt = await stripeAttempt(invoice.id);
    const payload = stripeEvent(attempt, { paymentIntent: `pi_${uid()}` });
    const unsigned = (headers: Record<string, string>) => stripeWebhook(request("/api/payments/stripe/webhook", { method: "POST", body: payload, headers }));
    expect((await unsigned({})).status).toBe(400);
    expect((await unsigned({ "stripe-signature": "t=1,v1=00" })).status).toBe(400);
    expect(await answer(await postStripe(payload.replaceAll(invoice.id, "missing").replaceAll(attempt.id, "missing").replace(attempt.providerSessionId!, "cs_other")))).toEqual([404, "Invoice not found"]);
    expect(await answer(await postStripe(payload.replaceAll(invoice.id, other.invoice.id)))).toEqual([403, "Payment ownership mismatch"]);
    const refund = JSON.stringify({ ...JSON.parse(payload), id: `evt_${uid()}`, type: "charge.refunded", data: { object: { id: "ch_1", object: "charge", payment_intent: "pi_unknown", amount: 1, amount_refunded: 1, currency: "idr", metadata: {} } } });
    expect(await answer(await postStripe(refund))).toEqual([404, "Payment attempt not found"]);
    const dispute = JSON.stringify({ ...JSON.parse(payload), id: `evt_${uid()}`, type: "charge.dispute.created", data: { object: { id: "dp_1", object: "dispute", payment_intent: "pi_unknown", amount: 1, currency: "idr" } } });
    expect((await postStripe(dispute)).status).toBe(200);
    expect((await ledger(invoice.id)).events).toHaveLength(0);
  });

  it("Stripe: follows a session that is paid later, fails or expires", async () => {
    const run = async (...types: string[]) => {
      const { invoice } = await paymentInvoice();
      const attempt = await stripeAttempt(invoice.id);
      const paymentIntent = `pi_${uid()}`;
      for (const type of types) {
        const payload = stripeEvent(attempt, { paymentIntent, type });
        expect((await postStripe(type.endsWith("completed") ? payload.replace('"payment_status":"paid"', '"payment_status":"unpaid"') : payload)).status, type).toBe(200);
      }
      const { attempts, invoice: after } = await ledger(invoice.id);
      return [attempts[0].status, after.status];
    };
    expect(await run("checkout.session.completed", "checkout.session.async_payment_succeeded")).toEqual(["SETTLED", "PAID"]);
    expect(await run("checkout.session.completed", "checkout.session.async_payment_failed")).toEqual(["FAILED", "SENT"]);
    expect(await run("checkout.session.expired")).toEqual(["EXPIRED", "SENT"]);
  });

  it("asks the provider to send it again when the database fails", async () => {
    const { invoice } = await paymentInvoice();
    const mid = await midtransAttempt(invoice.id);
    const str = await stripeAttempt(invoice.id);
    const failing = vi.spyOn(db, "$transaction").mockRejectedValue(new Error("connection lost"));
    expect((await postMidtrans(midtransNotificationBody(mid.providerOrderId!, "tx", "settlement"))).status).toBe(500);
    expect((await postStripe(stripeEvent(str, { paymentIntent: "pi_x" }))).status).toBe(500);
    failing.mockRestore();
    expect((await ledger(invoice.id)).payments).toHaveLength(0);
  });
});

describe("PAY-INT-06 starting a checkout", () => {
  const start = async (handler: typeof stripeCheckout, invoiceId: string, key?: string) => {
    const response = await handler(request("/api/payments/checkout", { method: "POST", body: { invoiceId }, headers: key ? { "idempotency-key": key } : {} }), routeParams({}));
    return { status: response.status, body: (await response.json()) as { attemptId: string; code?: string } };
  };
  const ownInvoice = async () => {
    const workspace = await paymentInvoice();
    signInAs(workspace.user);
    await resetStub();
    return workspace;
  };

  it("is only for the workspaces the money is meant for, in the app and on the shared page", async () => {
    const own = await ownInvoice();
    const stranger = await ownInvoice();
    vi.stubEnv("ONLINE_PAYMENT_WORKSPACE_IDS", own.organization.id);
    const share = async (invoiceId: string, provider: string) =>
      (await shareCheckout(request("/api/share/checkout", { method: "POST", body: { invoiceId, token: createInvoiceShareToken(invoiceId), provider } }))).status;

    signInAs(stranger.user);
    for (const [provider, handler] of [["stripe", stripeCheckout], ["midtrans", midtransCheckout]] as const) {
      expect(await start(handler, stranger.invoice.id)).toMatchObject({ status: 503, body: { code: "PAYMENT_NOT_CONFIGURED" } });
      expect(await share(stranger.invoice.id, provider)).toBe(503);
    }
    expect((await ledger(stranger.invoice.id)).attempts).toEqual([]);
    expect(await stubRequests()).toEqual([]);

    expect(await share(own.invoice.id, "midtrans")).toBe(200);
    signInAs(own.user);
    expect((await start(stripeCheckout, own.invoice.id)).status).toBe(200);
  });

  it("still records a payment that was started before its workspace was taken off the list", async () => {
    const { invoice } = await ownInvoice();
    expect((await start(midtransCheckout, invoice.id)).status).toBe(200);
    vi.stubEnv("ONLINE_PAYMENT_WORKSPACE_IDS", "");
    const [attempt] = (await ledger(invoice.id)).attempts;
    await postMidtrans(midtransNotificationBody(attempt.providerOrderId!, `mid-tx-${uid()}`, "settlement"));
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe("PAID");
  });

  it.each([
    ["stripe", stripeCheckout, "/v1/checkout/sessions"],
    ["midtrans", midtransCheckout, "/snap-sandbox/v1/transactions"],
  ])("%s: a second click opens the same payment page", async (_provider, handler, path) => {
    const { invoice } = await ownInvoice();
    const first = await start(handler, invoice.id);
    expect(first.status).toBe(200);
    expect(await start(handler, invoice.id)).toMatchObject({ status: 200, body: { attemptId: first.body.attemptId } });
    expect((await stubRequests()).filter((entry) => entry.path === path)).toHaveLength(1);
  });

  it("starts a new one when the old expired or the balance changed, and closes the old", async () => {
    const { user, organization, invoice } = await ownInvoice();
    const first = await start(stripeCheckout, invoice.id);
    await db.paymentAttempt.update({ where: { id: first.body.attemptId }, data: { expiresAt: new Date(Date.now() - 1) } });
    const second = await start(stripeCheckout, invoice.id);
    await recordPayment(db, { userId: user.id, organizationId: organization.id, source: "app" }, invoice.id, { amount: 50_000, paidAt: new Date(), method: "cash" });
    const third = await start(stripeCheckout, invoice.id);
    const { attempts } = await ledger(invoice.id);
    expect(attempts.map(({ id, status, amount }) => [id, status, amount])).toEqual([
      [first.body.attemptId, "EXPIRED", TOTAL],
      [second.body.attemptId, "EXPIRED", TOTAL],
      [third.body.attemptId, "PENDING", TOTAL - 50_000],
    ]);
  });

  it("does not reuse an idempotency key for another amount", async () => {
    const { user, organization, invoice } = await ownInvoice();
    const key = uid();
    const first = await start(stripeCheckout, invoice.id, key);
    expect(await start(stripeCheckout, invoice.id, key)).toMatchObject({ status: 200, body: { attemptId: first.body.attemptId } });
    await recordPayment(db, { userId: user.id, organizationId: organization.id, source: "app" }, invoice.id, { amount: 1, paidAt: new Date(), method: "cash" });
    expect(await start(stripeCheckout, invoice.id, key)).toMatchObject({ status: 409, body: { code: "IDEMPOTENCY_CONFLICT" } });
  });

  it("keeps the keys of two workspaces, and of the share page, apart", async () => {
    const [first, second] = [await ownInvoice(), await paymentInvoice()];
    const key = `share:stripe:${second.invoice.id}:1`;
    expect((await start(stripeCheckout, first.invoice.id, key)).status).toBe(200);
    signInAs(second.user);
    expect((await start(stripeCheckout, second.invoice.id, key)).status).toBe(200);
    const { attempts } = await ledger(second.invoice.id);
    expect(attempts.map(({ idempotencyKey }) => idempotencyKey)).toEqual([`app:${second.invoice.id}:${key}`]);
    expect((await start(stripeCheckout, second.invoice.id, "k".repeat(129))).status).toBe(400);
  });

  it("does not open the old page after the currency was corrected", async () => {
    const { invoice } = await ownInvoice();
    await db.invoice.update({ where: { id: invoice.id }, data: { currency: "USD" } });
    const first = await start(stripeCheckout, invoice.id);
    await db.invoice.update({ where: { id: invoice.id }, data: { currency: "SGD" } });
    const second = await start(stripeCheckout, invoice.id);
    expect(second.body.attemptId).not.toBe(first.body.attemptId);
    expect((await ledger(invoice.id)).attempts).toMatchObject([{ currency: "USD", status: "EXPIRED" }, { currency: "SGD", status: "PENDING" }]);
  });

  it("midtrans: the page and what was chosen on it end with the attempt, after a day", async () => {
    const { invoice } = await ownInvoice();
    const before = Date.now();
    await start(midtransCheckout, invoice.id);
    const [{ expiresAt }] = (await ledger(invoice.id)).attempts;
    const sent = (await stubRequests()).find(({ path }) => path === "/snap-sandbox/v1/transactions")!.json as { expiry: { start_time: string; duration: number; unit: string }; page_expiry: { duration: number; unit: string } };
    expect(sent.page_expiry).toEqual({ duration: sent.expiry.duration, unit: "minute" });
    expect(sent.expiry.start_time).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d \+0700$/);
    const endsAt = Date.parse(sent.expiry.start_time.replace(" ", "T").replace(" +0700", "+07:00")) + sent.expiry.duration * 60_000;
    expect(endsAt).toBeLessThanOrEqual(expiresAt!.getTime());
    expect(endsAt).toBeGreaterThan(before + 23.9 * 3_600_000);
  });

  it.each([
    ["stripe", stripeCheckout, "/v1/checkout/sessions"],
    ["midtrans", midtransCheckout, "/snap-sandbox/v1/transactions"],
  ])("%s: says so when the provider refuses, and lets the next click try again", async (_provider, handler, path) => {
    const { invoice } = await ownInvoice();
    await forceStubStatus(path, 400);
    expect(await start(handler, invoice.id)).toMatchObject({ status: 502, body: { code: "PAYMENT_PROVIDER_FAILED" } });
    expect((await ledger(invoice.id)).attempts).toMatchObject([{ status: "FAILED" }]);
    expect((await start(handler, invoice.id)).status).toBe(200);
  });

  it("is for members who may write, and for their own invoices", async () => {
    const { organization, invoice } = await ownInvoice();
    signInAs(await createMember(organization.id, "VIEWER"));
    expect((await start(stripeCheckout, invoice.id)).status).toBe(403);
    signInAs((await createUserWithWorkspace()).user);
    expect((await start(stripeCheckout, invoice.id)).status).toBe(404);
    expect((await ledger(invoice.id)).attempts).toHaveLength(0);
  });
});
