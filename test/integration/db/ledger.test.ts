// LED-INT-*: payments, credit notes, voiding and the invoice history.
// @covers: /api/invoices/[id]/payments, /api/invoices/[id]/payments/[paymentId], /api/invoices/[id]/void, /api/invoices/[id]/duplicate, /api/invoices/[id]/credit-notes, /api/invoices/[id]/credit-notes/[noteId]/pdf, /api/invoices/bulk, /api/payments, /api/receipts/create, /api/receipts/[id]/pdf (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST as bulk } from "@/app/api/invoices/bulk/route";
import { PATCH, PUT } from "@/app/api/invoices/[id]/route";
import { POST as credit } from "@/app/api/invoices/[id]/credit-notes/route";
import { GET as creditPdf } from "@/app/api/invoices/[id]/credit-notes/[noteId]/pdf/route";
import { POST as duplicate } from "@/app/api/invoices/[id]/duplicate/route";
import { POST as pay } from "@/app/api/invoices/[id]/payments/route";
import { DELETE as unpay } from "@/app/api/invoices/[id]/payments/[paymentId]/route";
import { POST as voidRoute } from "@/app/api/invoices/[id]/void/route";
import { GET as listPayments } from "@/app/api/payments/route";
import { POST as createReceipt } from "@/app/api/receipts/create/route";
import { GET as receiptPdf } from "@/app/api/receipts/[id]/pdf/route";
import { calculateInvoice } from "@/lib/invoices/calculate";
import { loadTimeline } from "@/lib/invoices/timeline";
import { settleInvoiceOnce } from "@/lib/payments/settlement";
import { clearRateLimiters } from "@/lib/rate-limit";

import { extractPdfText } from "../../helpers/pdf-text";
import { createUser, createUserWithWorkspace, DAY_MS, db, request, routeParams, signInAs, uid } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const post = (path: string, body?: unknown) => request(path, { method: "POST", body });
const payInvoice = (id: string, amount: number, extra: Record<string, unknown> = {}) =>
  pay(post(`/api/invoices/${id}/payments`, { amount, paidAt: new Date().toISOString(), ...extra }), routeParams({ id }));
const removePayment = (id: string, paymentId: string) =>
  unpay(request(`/api/invoices/${id}/payments/${paymentId}`, { method: "DELETE" }), routeParams({ id, paymentId }));
const creditInvoice = (id: string, amount: number, reason = "Returned goods") =>
  credit(post(`/api/invoices/${id}/credit-notes`, { amount, reason }), routeParams({ id }));
const voidInvoice = (id: string, reason = "Wrong client") => voidRoute(post(`/api/invoices/${id}/void`, { reason }), routeParams({ id }));
const patch = (id: string, status: string) => PATCH(request(`/api/invoices/${id}`, { method: "PATCH", body: { status } }), routeParams({ id }));
const read = (id: string) => db.invoice.findUniqueOrThrow({ where: { id } });
const codeOf = async (response: Response) => [response.status, (await response.json()).code];

const workspace = async () => {
  const context = await createUserWithWorkspace();
  signInAs(context.user);
  return context;
};

/** A SENT invoice of USD 30.03 plus 10% tax: 33.03. */
const invoiceOf = async ({ user, organization }: Awaited<ReturnType<typeof workspace>>, status: "DRAFT" | "SENT" = "SENT") => {
  const items = [{ name: "Work", qty: 3, price: 1_001 }];
  const { subtotal, tax, total, taxes } = calculateInvoice({ items, taxes: [{ name: "Tax", rateBps: 1_000 }] });
  return db.invoice.create({
    data: {
      number: `LED-${uid()}`,
      client: "Acme",
      items,
      subtotal,
      tax,
      total,
      taxes,
      currency: "USD",
      status,
      issuedAt: new Date(Date.now() - DAY_MS),
      dueAt: new Date(Date.now() + 9 * DAY_MS),
      userId: user.id,
      organizationId: organization.id,
    },
  });
};

beforeEach(() => clearRateLimiters());

describe("LED-INT-01 payments", () => {
  it("keeps the balance through partial payments and is paid with the last one", async () => {
    const invoice = await invoiceOf(await workspace());
    expect(invoice.total).toBe(3_303);

    expect((await payInvoice(invoice.id, 1_050, { method: "cash", note: "Deposit" })).status).toBe(201);
    expect(await read(invoice.id)).toMatchObject({ status: "SENT", paid: 1_050, paidAt: null });
    const paidAt = new Date(Date.now() - DAY_MS);
    expect((await payInvoice(invoice.id, 2_253, { paidAt: paidAt.toISOString() })).status).toBe(201);
    expect(await read(invoice.id)).toMatchObject({ status: "PAID", paid: 3_303 });

    const events = (await loadTimeline(db, invoice)).map(({ type }) => type);
    expect(events).toEqual(["PAID", "PAYMENT_RECORDED", "PAYMENT_RECORDED", "CREATED"]);
  });

  it("refuses more than the balance, zero, fractions, a future date and an unknown method", async () => {
    const invoice = await invoiceOf(await workspace());
    expect(await codeOf(await payInvoice(invoice.id, 3_304))).toEqual([409, "PAYMENT_EXCEEDS_BALANCE"]);
    expect((await payInvoice(invoice.id, 0)).status).toBe(400);
    expect((await payInvoice(invoice.id, 10.5)).status).toBe(400);
    expect((await payInvoice(invoice.id, 1, { method: "barter" })).status).toBe(400);
    expect(await codeOf(await payInvoice(invoice.id, 1, { paidAt: new Date(Date.now() + 3 * DAY_MS).toISOString() }))).toEqual([400, "PAYMENT_IN_FUTURE"]);
    expect(await db.payment.count({ where: { invoiceId: invoice.id } })).toBe(0);
  });

  it("does not take a payment on a draft", async () => {
    const invoice = await invoiceOf(await workspace(), "DRAFT");
    expect(await codeOf(await payInvoice(invoice.id, 100))).toEqual([409, "INVOICE_NOT_PAYABLE"]);
  });

  it("lets only one of two concurrent full payments through", async () => {
    const invoice = await invoiceOf(await workspace());
    const statuses = (await Promise.all([payInvoice(invoice.id, 3_303), payInvoice(invoice.id, 3_303)])).map(({ status }) => status).sort();
    expect(statuses).toEqual([201, 409]);
    expect(await read(invoice.id)).toMatchObject({ paid: 3_303, status: "PAID" });
  });

  it("reopens the invoice when a mistaken payment is removed, but keeps one with a receipt", async () => {
    const invoice = await invoiceOf(await workspace());
    const { data } = await (await payInvoice(invoice.id, 3_303)).json();
    const removed = await removePayment(invoice.id, data.payment.id);
    expect(removed.status).toBe(200);
    expect(await read(invoice.id)).toMatchObject({ status: "UNPAID", paid: 0, paidAt: null });

    const again = (await (await payInvoice(invoice.id, 100)).json()).data.payment;
    expect((await createReceipt(post("/api/receipts/create", { paymentId: again.id }), routeParams({}))).status).toBe(201);
    expect(await codeOf(await removePayment(invoice.id, again.id))).toEqual([409, "PAYMENT_HAS_RECEIPT"]);
  });

  it("marking as paid records the balance as a payment, and taking it back removes it", async () => {
    const invoice = await invoiceOf(await workspace());
    await payInvoice(invoice.id, 1_000);
    expect((await patch(invoice.id, "PAID")).status).toBe(200);
    expect((await db.payment.findMany({ where: { invoiceId: invoice.id }, orderBy: { createdAt: "asc" } })).map(({ paidAmount }) => paidAmount)).toEqual([1_000, 2_303]);
    expect((await patch(invoice.id, "SENT")).status).toBe(200);
    expect(await read(invoice.id)).toMatchObject({ status: "SENT", paid: 0, paidAt: null });
    expect(await codeOf(await patch(invoice.id, "DRAFT"))).toEqual([409, "INVALID_STATUS_CHANGE"]);
  });

  it("an online payment cannot be removed or reverted by hand", async () => {
    const invoice = await invoiceOf(await workspace());
    const payment = await db.payment.create({
      data: { invoiceId: invoice.id, paidAmount: 3_303, paidCurrency: "USD", paidAt: new Date(), gatewayProvider: "stripe", gatewayPaymentId: uid() },
    });
    await db.invoice.update({ where: { id: invoice.id }, data: { status: "PAID", paid: 3_303 } });
    expect(await codeOf(await removePayment(invoice.id, payment.id))).toEqual([409, "PAYMENT_FROM_PROVIDER"]);
    expect(await codeOf(await patch(invoice.id, "SENT"))).toEqual([409, "PAYMENT_FROM_PROVIDER"]);
  });
});

describe("LED-INT-02 credit notes", () => {
  it("credits exactly the invoice and its taxes in parts, and settles it", async () => {
    const invoice = await invoiceOf(await workspace());
    const notes = [];
    for (const amount of [1_101, 1_101, 1_101]) notes.push((await (await creditInvoice(invoice.id, amount)).json()).data.creditNote);

    expect(notes.map(({ number }: { number: string }) => number.slice(-3))).toEqual(["001", "002", "003"]);
    expect(notes.reduce((sum: number, note: { tax: number }) => sum + note.tax, 0)).toBe(invoice.tax);
    expect(notes.reduce((sum: number, note: { taxes: Array<{ base: number }> }) => sum + note.taxes[0].base, 0)).toBe(invoice.subtotal);
    expect(await read(invoice.id)).toMatchObject({ status: "PAID", credited: 3_303, paid: 0 });
    expect(await codeOf(await creditInvoice(invoice.id, 1))).toEqual([409, "CREDIT_EXCEEDS_TOTAL"]);
  });

  it("lowers what can still be paid, and does not change the invoice itself", async () => {
    const invoice = await invoiceOf(await workspace());
    await creditInvoice(invoice.id, 303);
    expect(await codeOf(await payInvoice(invoice.id, 3_001))).toEqual([409, "PAYMENT_EXCEEDS_BALANCE"]);
    expect((await payInvoice(invoice.id, 3_000)).status).toBe(201);
    expect(await read(invoice.id)).toMatchObject({ status: "PAID", total: 3_303, tax: invoice.tax, paid: 3_000, credited: 303 });
  });

  it("prints the credit note with its number, invoice and reason", async () => {
    const invoice = await invoiceOf(await workspace());
    const { creditNote } = (await (await creditInvoice(invoice.id, 1_101, "Late delivery")).json()).data;
    const pdf = await creditPdf(request("/x"), routeParams({ id: invoice.id, noteId: creditNote.id }));
    expect(pdf.status).toBe(200);
    const text = extractPdfText(Buffer.from(await pdf.arrayBuffer()));
    for (const expected of [creditNote.number, invoice.number, "Late delivery", "$11.01", "$1.00"]) expect(text).toContain(expected);
  });

  it("needs an issued invoice and a reason", async () => {
    const context = await workspace();
    const draft = await invoiceOf(context, "DRAFT");
    expect(await codeOf(await creditInvoice(draft.id, 100))).toEqual([409, "INVOICE_NOT_ISSUED"]);
    expect((await creditInvoice((await invoiceOf(context)).id, 100, " ")).status).toBe(400);
  });
});

describe("LED-INT-03 void", () => {
  it("keeps the invoice and its number but takes no payment, edit or credit note any more", async () => {
    const invoice = await invoiceOf(await workspace());
    expect((await voidInvoice(invoice.id, "Sent twice")).status).toBe(200);
    expect(await read(invoice.id)).toMatchObject({ status: "VOID", number: invoice.number, voidReason: "Sent twice", total: 3_303 });

    expect(await codeOf(await payInvoice(invoice.id, 100))).toEqual([409, "INVOICE_NOT_PAYABLE"]);
    expect(await codeOf(await creditInvoice(invoice.id, 100))).toEqual([409, "INVOICE_NOT_ISSUED"]);
    expect(await codeOf(await patch(invoice.id, "PAID"))).toEqual([409, "INVALID_STATUS_CHANGE"]);
    expect(await codeOf(await voidInvoice(invoice.id))).toEqual([409, "INVOICE_NOT_VOIDABLE"]);
    expect((await patch(invoice.id, "VOID")).status).toBe(400);
    const body = { id: invoice.id, client: "Other", items: [{ name: "x", qty: 1, price: 1 }], dueAt: null, issuedAt: invoice.issuedAt.toISOString(), revisionReason: "x" };
    expect(await codeOf(await PUT(request(`/api/invoices/${invoice.id}`, { method: "PUT", body }), routeParams({ id: invoice.id })))).toEqual([409, "INVOICE_LOCKED"]);
  });

  it("is refused once money was received", async () => {
    const invoice = await invoiceOf(await workspace());
    await payInvoice(invoice.id, 100);
    expect(await codeOf(await voidInvoice(invoice.id))).toEqual([409, "INVOICE_HAS_PAYMENTS"]);
  });

  it("flags an online payment that arrives afterwards for a refund", async () => {
    const invoice = await invoiceOf(await workspace());
    const attempt = await db.paymentAttempt.create({ data: { invoiceId: invoice.id, provider: "stripe", idempotencyKey: uid(), amount: 3_303, currency: "USD" } });
    await voidInvoice(invoice.id);
    const createPayment = vi.fn();
    const outcome = await db.$transaction((tx) => settleInvoiceOnce(tx, { attemptId: attempt.id, invoiceId: invoice.id, gatewayPaymentId: "pi", currency: "USD", createPayment }));
    expect(outcome).toEqual({ kind: "duplicate", reason: "invoice_void", settledPaymentId: null });
    expect(createPayment).not.toHaveBeenCalled();
  });
});

describe("LED-INT-04 revising a partly paid invoice", () => {
  it("allows a new total from the paid amount up, and settles when it is covered", async () => {
    const invoice = await invoiceOf(await workspace());
    await payInvoice(invoice.id, 1_100);
    const put = (price: number, currency = "USD") =>
      PUT(
        request(`/api/invoices/${invoice.id}`, {
          method: "PUT",
          body: { id: invoice.id, client: "Acme", currency, taxes: [], items: [{ name: "Work", qty: 1, price }], dueAt: null, issuedAt: invoice.issuedAt.toISOString(), revisionReason: "Agreed" },
        }),
        routeParams({ id: invoice.id }),
      );
    expect(await codeOf(await put(1_099))).toEqual([409, "TOTAL_BELOW_PAID"]);
    expect(await codeOf(await put(9_999, "EUR"))).toEqual([409, "INVOICE_HAS_PAYMENTS"]);
    expect((await put(1_100)).status).toBe(200);
    expect(await read(invoice.id)).toMatchObject({ status: "PAID", total: 1_100, paid: 1_100 });
    expect(await codeOf(await put(2_000))).toEqual([409, "INVOICE_LOCKED"]);
  });
});

describe("LED-INT-05 duplicate and bulk actions", () => {
  it("copies content and payment term into a new draft without payments or history", async () => {
    const context = await workspace();
    const invoice = await invoiceOf(context);
    await payInvoice(invoice.id, 3_303);
    const response = await duplicate(post(`/api/invoices/${invoice.id}/duplicate`), routeParams({ id: invoice.id }));
    expect(response.status).toBe(201);
    const { data } = await response.json();
    expect(data).toMatchObject({ status: "DRAFT", client: "Acme", currency: "USD", total: 3_303, paid: 0, items: invoice.items });
    expect(data.number).not.toBe(invoice.number);
    expect(new Date(data.dueAt).getTime() - new Date(data.issuedAt).getTime()).toBe(10 * DAY_MS);
  });

  it("applies an action to each invoice on its own and reports the ones it refused", async () => {
    const context = await workspace();
    const [draft, sent, foreign] = [await invoiceOf(context, "DRAFT"), await invoiceOf(context), await invoiceOf(await workspace())];
    signInAs(context.user);
    const run = async (action: string) => (await (await bulk(post("/api/invoices/bulk", { action, ids: [draft.id, sent.id, foreign.id] }), routeParams({}))).json()).data;

    expect(await run("delete")).toEqual({
      succeeded: 1,
      results: [{ id: draft.id, ok: true }, { id: sent.id, ok: false, code: "INVOICE_NOT_DRAFT" }, { id: foreign.id, ok: false, code: "INVOICE_NOT_FOUND" }],
    });
    expect(await run("markPaid")).toMatchObject({ succeeded: 1 });
    expect((await read(sent.id)).status).toBe("PAID");
    expect((await read(foreign.id)).status).toBe("SENT");
    expect((await bulk(post("/api/invoices/bulk", { action: "explode", ids: [sent.id] }), routeParams({}))).status).toBe(400);
  });
});

describe("LED-INT-06 receipts", () => {
  it("prints a receipt for a partial payment with the paid amount", async () => {
    const context = await workspace();
    const invoice = await invoiceOf(context);
    const { payment } = (await (await payInvoice(invoice.id, 1_050)).json()).data;
    const { receiptId, receiptNo } = await (await createReceipt(post("/api/receipts/create", { paymentId: payment.id }), routeParams({}))).json();

    const pdf = await receiptPdf(request("/x"), routeParams({ id: receiptId }));
    const text = extractPdfText(Buffer.from(await pdf.arrayBuffer()));
    for (const expected of [receiptNo, invoice.number, "$10.50", "$33.03", "PAID", `/receipts/${receiptId}/verify?token=`]) expect(text.replace(/\n/g, "")).toContain(expected);

    const list = await (await listPayments(request(`/api/payments?q=${receiptNo}`), routeParams({}))).json();
    expect(list.items).toEqual([expect.objectContaining({ id: payment.id, amount: 1_050, currency: "USD", invoiceNo: invoice.number })]);
  });
});

describe("LED-INT-07 access", () => {
  it("is closed to other workspaces, viewers and visitors", async () => {
    const owner = await workspace();
    const invoice = await invoiceOf(owner);
    const { payment } = (await (await payInvoice(invoice.id, 100)).json()).data;
    const { creditNote } = (await (await creditInvoice(invoice.id, 100)).json()).data;
    const calls = () => [
      payInvoice(invoice.id, 1),
      removePayment(invoice.id, payment.id),
      creditInvoice(invoice.id, 1),
      voidInvoice(invoice.id),
      duplicate(post(`/api/invoices/${invoice.id}/duplicate`), routeParams({ id: invoice.id })),
      createReceipt(post("/api/receipts/create", { paymentId: payment.id }), routeParams({})),
    ];
    const statuses = async (responses: Promise<Response>[]) => (await Promise.all(responses)).map(({ status }) => status);
    const pdf = () => creditPdf(request("/x"), routeParams({ id: invoice.id, noteId: creditNote.id }));

    await workspace();
    expect(await statuses([...calls(), pdf()])).toEqual(Array(7).fill(404));

    const viewer = await createUser();
    await db.membership.create({ data: { organizationId: owner.organization.id, userId: viewer.id, role: "VIEWER" } });
    await db.user.update({ where: { id: viewer.id }, data: { activeOrganizationId: owner.organization.id } });
    signInAs(viewer);
    expect(await statuses(calls())).toEqual(Array(6).fill(403));
    expect((await pdf()).status).toBe(200);

    signInAs(null);
    expect(await statuses([...calls(), pdf()])).toEqual(Array(7).fill(401));
    expect(await read(invoice.id)).toMatchObject({ paid: 100, credited: 100, status: "SENT" });
  });
});
