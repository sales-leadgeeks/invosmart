import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { AuditAction, AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import type { CreditNoteRow, Db, DbTx, InvoiceRow, PaymentRow } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { creditedTaxes } from "@/lib/invoices/calculate";
import { MAX_MONEY } from "@/lib/money";
import { nextDocumentNumber, numberingScope } from "@/lib/numbering";
import { lockInvoice } from "@/lib/payments/locks";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/payments/methods";
import type { InvoiceStatusValue } from "@/lib/schemas";
import { captureServerEvent } from "@/lib/server-telemetry";
import { getDocumentDefaults, readTaxLines } from "@/lib/tax";

import type { InvoiceActor } from "./service";

/**
 * What was paid, refunded and credited on an invoice, and what follows from it.
 *
 * Payment and CreditNote rows are the record; `paid`, `credited`, `status` and
 * `paidAt` on the invoice are derived from them by refreshInvoiceBalance() in
 * the transaction that changes a row, with the invoice locked.
 *
 * A partial refund does not make the client owe the money again, so it leaves
 * a paid invoice paid. Refunding a payment in full does reopen it.
 */

/** Issued and not settled. */
export const OPEN_STATUSES = ["SENT", "UNPAID", "OVERDUE"] as const satisfies readonly InvoiceStatusValue[];

export const isOpenStatus = (status: string): boolean => (OPEN_STATUSES as readonly string[]).includes(status);

type Balance = Pick<InvoiceRow, "status" | "total" | "paid" | "credited">;

/** What the client still has to pay. */
export const balanceDue = ({ status, total, paid, credited }: Balance): number =>
  isOpenStatus(status) ? Math.max(0, total - paid - credited) : 0;

/** What the client paid beyond what they owed, for example after a credit note. */
export const overpaid = ({ status, total, paid, credited }: Balance): number =>
  status === "DRAFT" ? 0 : Math.max(0, paid + credited - total);

export type InvoiceEventType =
  | "CREATED"
  | "ISSUED"
  | "REVISED"
  | "EMAILED"
  | "REMINDED"
  | "PAYMENT_RECORDED"
  | "PAYMENT_REMOVED"
  | "REFUNDED"
  | "CREDITED"
  | "PAID"
  | "REOPENED"
  | "VOIDED";

export const recordInvoiceEvent = (
  tx: Pick<DbTx, "invoiceEvent">,
  invoiceId: string,
  type: InvoiceEventType,
  { actorId = null, ...data }: { actorId?: string | null } & Record<string, Prisma.InputJsonValue | null | undefined> = {},
) => tx.invoiceEvent.create({ data: { invoiceId, type, actorId, data: data as Prisma.InputJsonObject } });

const isEffective = (payment: Pick<PaymentRow, "paidAmount" | "refundedAmount">) => payment.refundedAmount < payment.paidAmount;

/** Recorded by a person, not confirmed by a payment provider. */
export const isManualPayment = (payment: Pick<PaymentRow, "gatewayProvider" | "attemptId">) =>
  !payment.gatewayProvider && !payment.attemptId;

/** Derives the invoice's amounts and status from its rows. The caller holds the invoice lock. */
export const refreshInvoiceBalance = async (
  tx: DbTx,
  invoiceId: string,
  { actorId = null, now = new Date() }: { actorId?: string | null; now?: Date } = {},
): Promise<InvoiceRow> => {
  const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  const payments = await tx.payment.findMany({ where: { invoiceId }, orderBy: { paidAt: "asc" } });
  const creditNotes = await tx.creditNote.findMany({ where: { invoiceId } });

  const effective = payments.filter(isEffective);
  const paid = payments.reduce((sum, payment) => sum + payment.paidAmount - payment.refundedAmount, 0);
  const credited = creditNotes.reduce((sum, note) => sum + note.amount, 0);
  const covered = effective.reduce((sum, payment) => sum + payment.paidAmount, 0) + credited;

  let status: InvoiceStatusValue = invoice.status;
  if (status !== "DRAFT" && status !== "VOID") {
    // An invoice without an amount is only settled once someone says so.
    const settled = covered >= invoice.total && (covered > 0 || status === "PAID");
    if (settled) status = "PAID";
    else if (status === "PAID") status = "UNPAID";
  }
  const becamePaid = status === "PAID" && invoice.status !== "PAID";
  const updated = await tx.invoice.update({
    where: { id: invoiceId },
    data: {
      paid,
      credited,
      status,
      paidAt: status === "PAID" ? (becamePaid ? (effective.at(-1)?.paidAt ?? now) : invoice.paidAt) : null,
    },
  });
  if (becamePaid) await recordInvoiceEvent(tx, invoiceId, "PAID", { actorId });
  if (invoice.status === "PAID" && status !== "PAID") await recordInvoiceEvent(tx, invoiceId, "REOPENED", { actorId });
  return updated;
};

/** Row filter for the actor's workspace; compat rows without one belong to their user. */
const scopeOf = ({ organizationId, userId }: InvoiceActor) => (organizationId ? { organizationId } : { userId });

/**
 * Finds the invoice in the actor's workspace and locks it until the transaction
 * ends. The scope check comes first, so another workspace's row is never locked.
 */
export const lockInvoiceInScope = async (tx: DbTx, actor: InvoiceActor, id: string): Promise<InvoiceRow> => {
  const where = { id, ...scopeOf(actor) };
  if (!(await tx.invoice.findFirst({ where, select: { id: true } }))) throw notFoundError("Invoice");
  await lockInvoice(tx, id);
  const invoice = await tx.invoice.findFirst({ where });
  if (!invoice) throw notFoundError("Invoice");
  return invoice;
};

const audit = (actor: InvoiceActor, invoice: InvoiceRow, event: string, details: Record<string, unknown>) =>
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action: AuditAction.INVOICE_UPDATE,
    entity: AuditEntity.INVOICE,
    entityId: invoice.id,
    details: { event, number: invoice.number, currency: invoice.currency, status: invoice.status, source: actor.source, ...details },
    ipAddress: actor.ipAddress,
  });

export const PaymentInputSchema = z
  .object({
    amount: z.number().int().positive().max(MAX_MONEY),
    paidAt: z.string().datetime(),
    method: z.enum(PAYMENT_METHODS).default("bank_transfer"),
    note: z.string().trim().max(500).nullish(),
  })
  .strict();

export type PaymentInput = { amount: number; paidAt: Date; method: PaymentMethod; note?: string | null };

/** For callers that already hold the invoice lock. */
export const insertManualPayment = async (tx: DbTx, actor: InvoiceActor, invoice: InvoiceRow, input: PaymentInput, now: Date) => {
  if (!isOpenStatus(invoice.status)) throw new DomainError("INVOICE_NOT_PAYABLE", "Payments can only be recorded on an issued, unpaid invoice", 409);
  if (input.amount > balanceDue(invoice)) throw new DomainError("PAYMENT_EXCEEDS_BALANCE", "The payment is larger than the balance due", 409);
  // A day of tolerance for users ahead of the server's time zone.
  if (input.paidAt.getTime() > now.getTime() + 86_400_000) throw new DomainError("PAYMENT_IN_FUTURE", "The payment date is in the future");
  const payment = await tx.payment.create({
    data: {
      invoiceId: invoice.id,
      paidAmount: input.amount,
      paidCurrency: invoice.currency,
      paidAt: input.paidAt,
      method: input.method,
      note: input.note || null,
    },
  });
  await recordInvoiceEvent(tx, invoice.id, "PAYMENT_RECORDED", { actorId: actor.userId, amount: input.amount, method: input.method });
  return { payment, invoice: await refreshInvoiceBalance(tx, invoice.id, { actorId: actor.userId, now }) };
};

export const recordPayment = async (db: Db, actor: InvoiceActor, invoiceId: string, input: PaymentInput, now = new Date()) => {
  const result = await db.$transaction(async (tx) =>
    insertManualPayment(tx, actor, await lockInvoiceInScope(tx, actor, invoiceId), input, now),
  );
  audit(actor, result.invoice, "PAYMENT_RECORDED", { paymentId: result.payment.id, amount: input.amount, method: input.method });
  if (result.invoice.status === "PAID") {
    void captureServerEvent("invoice_paid", { invoiceId, total: result.invoice.total, currency: result.invoice.currency });
  }
  return result;
};

const assertRemovable = async (tx: DbTx, payment: PaymentRow) => {
  if (!isManualPayment(payment)) throw new DomainError("PAYMENT_FROM_PROVIDER", "This payment was made online; refund it at the payment provider", 409);
  if (await tx.receipt.findFirst({ where: { paymentId: payment.id }, select: { id: true } })) {
    throw new DomainError("PAYMENT_HAS_RECEIPT", "A receipt was issued for this payment", 409);
  }
};

/** Undoes a payment that was recorded by mistake. */
export const removePayment = async (db: Db, actor: InvoiceActor, invoiceId: string, paymentId: string): Promise<InvoiceRow> => {
  const { invoice, payment } = await db.$transaction(async (tx) => {
    await lockInvoiceInScope(tx, actor, invoiceId);
    const payment = await tx.payment.findFirst({ where: { id: paymentId, invoiceId } });
    if (!payment) throw notFoundError("Payment");
    await assertRemovable(tx, payment);
    await tx.payment.delete({ where: { id: payment.id } });
    await recordInvoiceEvent(tx, invoiceId, "PAYMENT_REMOVED", { actorId: actor.userId, amount: payment.paidAmount });
    return { payment, invoice: await refreshInvoiceBalance(tx, invoiceId, { actorId: actor.userId }) };
  });
  audit(actor, invoice, "PAYMENT_REMOVED", { paymentId, amount: payment.paidAmount });
  return invoice;
};

/** Reverts "mark as paid": removes the manual payments of a paid invoice whose lock the caller holds. */
export const removeManualPayments = async (tx: DbTx, actor: InvoiceActor, invoice: InvoiceRow): Promise<InvoiceRow> => {
  const payments = (await tx.payment.findMany({ where: { invoiceId: invoice.id } })).filter(isEffective);
  for (const payment of payments) await assertRemovable(tx, payment);
  await tx.payment.deleteMany({ where: { id: { in: payments.map(({ id }) => id) } } });
  for (const payment of payments) {
    await recordInvoiceEvent(tx, invoice.id, "PAYMENT_REMOVED", { actorId: actor.userId, amount: payment.paidAmount });
  }
  return refreshInvoiceBalance(tx, invoice.id, { actorId: actor.userId });
};

export const CreditNoteInputSchema = z
  .object({ amount: z.number().int().positive().max(MAX_MONEY), reason: z.string().trim().min(1).max(300) })
  .strict();

export const createCreditNote = async (
  db: Db,
  actor: InvoiceActor,
  invoiceId: string,
  { amount, reason }: z.output<typeof CreditNoteInputSchema>,
  now = new Date(),
): Promise<{ creditNote: CreditNoteRow; invoice: InvoiceRow }> => {
  const result = await db.$transaction(async (tx) => {
    const invoice = await lockInvoiceInScope(tx, actor, invoiceId);
    if (invoice.status === "DRAFT" || invoice.status === "VOID") {
      throw new DomainError("INVOICE_NOT_ISSUED", "Credit notes need an issued invoice", 409);
    }
    if (amount > invoice.total - invoice.credited) {
      throw new DomainError("CREDIT_EXCEEDS_TOTAL", "The credit is larger than what is left of the invoice", 409);
    }
    const taxes = creditedTaxes(readTaxLines(invoice), { total: invoice.total, credited: invoice.credited, amount });
    const { timeZone } = await getDocumentDefaults(tx, actor.organizationId);
    const number = await nextDocumentNumber(tx, { scope: numberingScope(actor), kind: "creditNote", date: now, timeZone });
    const creditNote = await tx.creditNote.create({
      data: {
        organizationId: invoice.organizationId,
        invoiceId,
        number,
        currency: invoice.currency,
        amount,
        tax: taxes.reduce((sum, line) => sum + line.amount, 0),
        taxes: taxes as unknown as Prisma.InputJsonValue,
        reason,
        issuedAt: now,
        createdById: actor.userId,
      },
    });
    await recordInvoiceEvent(tx, invoiceId, "CREDITED", { actorId: actor.userId, amount, number, reason });
    return { creditNote, invoice: await refreshInvoiceBalance(tx, invoiceId, { actorId: actor.userId, now }) };
  });
  audit(actor, result.invoice, "CREDIT_NOTE_CREATED", { creditNoteId: result.creditNote.id, creditNote: result.creditNote.number, amount, reason });
  return result;
};

export const VoidInputSchema = z.object({ reason: z.string().trim().min(1).max(300) }).strict();

/** Cancels an issued invoice. It keeps its number and content and can no longer be paid. */
export const voidInvoice = async (db: Db, actor: InvoiceActor, invoiceId: string, reason: string, now = new Date()): Promise<InvoiceRow> => {
  const updated = await db.$transaction(async (tx) => {
    const invoice = await lockInvoiceInScope(tx, actor, invoiceId);
    if (!isOpenStatus(invoice.status)) throw new DomainError("INVOICE_NOT_VOIDABLE", "Only an issued, unpaid invoice can be voided", 409);
    if (invoice.paid > 0 || invoice.credited > 0) {
      throw new DomainError("INVOICE_HAS_PAYMENTS", "The invoice has payments or credit notes; use a credit note instead", 409);
    }
    // A checkout that is already open can still be paid; the webhook then flags
    // that money for a refund (lib/payments/settlement.ts).
    await recordInvoiceEvent(tx, invoiceId, "VOIDED", { actorId: actor.userId, reason });
    return tx.invoice.update({ where: { id: invoiceId }, data: { status: "VOID", voidedAt: now, voidReason: reason } });
  });
  audit(actor, updated, "INVOICE_VOIDED", { reason });
  return updated;
};
