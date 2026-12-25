import type { Prisma } from "@prisma/client";
import type { z } from "zod";

import { AuditAction, AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import type { Db, DbTx, InvoiceRow } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { isInvoiceOverdue } from "@/lib/invoices";
import { assertClientInScope, documentColumns, readDocumentContent, readLineItems } from "@/lib/invoices/documents";
import { publish } from "@/lib/events/publish";
import { recordInvoiceEvent, webhookInvoice } from "@/lib/invoices/events";
import {
  balanceDue,
  insertManualPayment,
  isOpenStatus,
  lockInvoiceInScope,
  refreshInvoiceBalance,
  removeManualPayments,
} from "@/lib/invoices/ledger";
import { nextDocumentNumber, numberingScope, reserveDocumentNumber, type NextNumberInput } from "@/lib/numbering";
import type { InvoiceFormSchema, InvoiceStatusValue } from "@/lib/schemas";
import { captureServerEvent } from "@/lib/server-telemetry";
import { getDocumentDefaults } from "@/lib/tax";

/** Who acts, and in which workspace. Built from a resolved membership or API key only. */
export type InvoiceActor = {
  organizationId: string | null;
  userId: string;
  ipAddress?: string | null;
  /** Where the change came from, for the audit log: "app", "api-v1", "template", "recurring"... */
  source: string;
};

export type InvoiceContentInput = z.output<typeof InvoiceFormSchema>;

/** Row filter for the actor's workspace; compat rows without one belong to their user. */
export const invoiceScope = ({ organizationId, userId }: Pick<InvoiceActor, "organizationId" | "userId">) =>
  organizationId ? { organizationId } : { userId };

const auditDetails = (invoice: InvoiceRow, source: string) => ({
  number: invoice.number,
  client: invoice.client,
  currency: invoice.currency,
  subtotal: invoice.subtotal,
  tax: invoice.tax,
  total: invoice.total,
  status: invoice.status,
  dueAt: invoice.dueAt?.toISOString() ?? null,
  source,
});

export type CreateInvoiceInput = InvoiceContentInput & {
  status?: "DRAFT" | "SENT";
  issuedAt?: Date;
  /** An imported invoice keeps its own number; others get the next one. */
  number?: string;
};

/**
 * The counter does not know the numbers that the release before it handed out
 * while both were running, during a deploy or after a rollback. Without this
 * check such a number would stop the workspace from creating invoices.
 */
const nextFreeNumber = async (tx: DbTx, actor: InvoiceActor, input: Omit<NextNumberInput, "kind">): Promise<string> => {
  for (;;) {
    const number = await nextDocumentNumber(tx, { ...input, kind: "invoice" });
    if (!(await tx.invoice.findFirst({ where: { ...invoiceScope(actor), number }, select: { id: true } }))) return number;
  }
};

/** Inserts an invoice inside the caller's transaction. Use `createInvoice` unless you have one. */
export const insertInvoice = async (
  tx: DbTx,
  actor: InvoiceActor,
  { status = "DRAFT", issuedAt = new Date(), number: givenNumber, ...content }: CreateInvoiceInput,
): Promise<InvoiceRow> => {
  await assertClientInScope(tx, invoiceScope(actor), content.clientId);
  const defaults = await getDocumentDefaults(tx, actor.organizationId);
  const scope = numberingScope(actor);
  if (givenNumber) await reserveDocumentNumber(tx, { scope, kind: "invoice", number: givenNumber });
  const number = givenNumber ?? (await nextFreeNumber(tx, actor, { scope, date: issuedAt, timeZone: defaults.timeZone }));
  const invoice = await tx.invoice.create({
    data: {
      ...documentColumns(content, defaults),
      number,
      client: content.client,
      clientId: content.clientId ?? null,
      status,
      issuedAt,
      dueAt: content.dueAt ? new Date(content.dueAt) : null,
      notes: content.notes ?? null,
      userId: actor.userId,
      ...(actor.organizationId ? { organizationId: actor.organizationId } : {}),
    },
  });
  await recordInvoiceEvent(tx, invoice, "CREATED", { actorId: actor.userId, source: actor.source });
  if (status === "SENT") await recordInvoiceEvent(tx, invoice, "ISSUED", { actorId: actor.userId });
  return invoice;
};

export const recordInvoiceCreated = (invoice: InvoiceRow, actor: InvoiceActor, extra: Record<string, unknown> = {}) => {
  void captureServerEvent("invoice_created", {
    invoiceId: invoice.id,
    status: invoice.status,
    amount: invoice.total,
    currency: invoice.currency,
    source: actor.source,
  });
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action: AuditAction.INVOICE_CREATE,
    entity: AuditEntity.INVOICE,
    entityId: invoice.id,
    details: { ...auditDetails(invoice, actor.source), ...extra },
    ipAddress: actor.ipAddress,
  });
};

/** Allocates the number and inserts the invoice in one transaction. */
export const createInvoice = async (
  db: Db,
  actor: InvoiceActor,
  input: CreateInvoiceInput,
  auditExtra?: Record<string, unknown>,
): Promise<InvoiceRow> => {
  const invoice = await db.$transaction((tx) => insertInvoice(tx, actor, input));
  recordInvoiceCreated(invoice, actor, auditExtra);
  return invoice;
};

const recordInvoiceUpdated = (previous: InvoiceRow, updated: InvoiceRow, actor: InvoiceActor, revisionReason?: string) => {
  void captureServerEvent("invoice_updated", {
    invoiceId: updated.id,
    status: updated.status,
    total: updated.total,
    currency: updated.currency,
  });
  if (updated.status === "PAID" && previous.status !== "PAID") {
    void captureServerEvent("invoice_paid", { invoiceId: updated.id, total: updated.total, currency: updated.currency });
  }
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action: AuditAction.INVOICE_UPDATE,
    entity: AuditEntity.INVOICE,
    entityId: updated.id,
    details: {
      ...auditDetails(updated, actor.source),
      previousStatus: previous.status,
      nextStatus: updated.status,
      statusChanged: previous.status !== updated.status,
      ...(previous.total !== updated.total || previous.currency !== updated.currency
        ? { previousTotal: previous.total, previousCurrency: previous.currency }
        : {}),
      ...(revisionReason ? { revisionReason } : {}),
      paidAt: updated.paidAt?.toISOString() ?? null,
    },
    ipAddress: actor.ipAddress,
  });
};

export type UpdateInvoiceInput = Partial<InvoiceContentInput> & {
  status?: InvoiceStatusValue;
  issuedAt?: Date;
  revisionReason?: string;
};

/** Compares lines by value: JSONB does not keep the key order they were sent in. */
const lineSignature = (items: unknown): string =>
  JSON.stringify(
    readLineItems(items).map(({ name, qty, price, discount, taxes }) => [
      name,
      qty,
      price,
      discount ? [discount.type, discount.value] : null,
      taxes ? taxes.map((tax) => [tax.name, tax.rateBps]) : null,
    ]),
  );

/** What the recipient relies on once an invoice is issued. */
const issuedContentChanged = (existing: InvoiceRow, input: UpdateInvoiceInput, amounts: Partial<InvoiceRow>): boolean => {
  return (
    (input.client !== undefined && input.client !== existing.client) ||
    (input.issuedAt !== undefined && input.issuedAt.getTime() !== existing.issuedAt.getTime()) ||
    (Object.keys(amounts).length > 0 &&
      (lineSignature(amounts.items) !== lineSignature(existing.items) ||
        (["currency", "subtotal", "tax", "total", "discount", "taxInclusive"] as const).some((key) => amounts[key] !== existing[key])))
  );
};

/**
 * Changes the given fields only. Amounts are recomputed when, and only when,
 * something they depend on is part of the input.
 */
export const updateInvoice = async (
  db: Db,
  actor: InvoiceActor,
  id: string,
  input: UpdateInvoiceInput,
  now: Date = new Date(),
): Promise<InvoiceRow> => {
  const { previous, updated } = await db.$transaction((tx) => applyInvoiceUpdate(tx, actor, id, input, now));
  recordInvoiceUpdated(previous, updated, actor, input.revisionReason);
  return updated;
};

const applyInvoiceUpdate = async (db: DbTx, actor: InvoiceActor, id: string, input: UpdateInvoiceInput, now: Date) => {
  // The lock keeps a payment webhook from settling the invoice in between.
  const existing = await lockInvoiceInScope(db, actor, id);
  await assertClientInScope(db, invoiceScope(actor), input.clientId);

  const { items, currency, taxes, taxInclusive, discount } = input;
  const repriced = [items, currency, taxes, taxInclusive, discount].some((value) => value !== undefined);
  const current = readDocumentContent(existing);
  const amounts = repriced
    ? documentColumns(
        {
          ...current,
          // New document taxes replace the taxes stored on the current lines.
          items: items ?? (taxes === undefined ? current.items : current.items.map((item) => ({ ...item, taxes: null }))),
          ...(currency === undefined ? {} : { currency }),
          ...(taxes === undefined ? {} : { taxes }),
          ...(taxInclusive === undefined ? {} : { taxInclusive }),
          ...(discount === undefined ? {} : { discount }),
        },
        { taxes: [], taxInclusive: existing.taxInclusive },
      )
    : {};

  const revised = existing.status !== "DRAFT" && issuedContentChanged(existing, input, amounts as Partial<InvoiceRow>);
  if (revised) assertRevisable(existing, input, amounts as Partial<InvoiceRow>);

  const data: Prisma.InvoiceUncheckedUpdateInput = {
    ...amounts,
    ...(input.client === undefined ? {} : { client: input.client }),
    ...(input.clientId === undefined ? {} : { clientId: input.clientId }),
    ...(input.notes === undefined ? {} : { notes: input.notes }),
    ...(input.issuedAt === undefined ? {} : { issuedAt: input.issuedAt }),
    ...(input.dueAt === undefined ? {} : { dueAt: input.dueAt ? new Date(input.dueAt) : null }),
  };
  let updated = Object.keys(data).length > 0 ? await db.invoice.update({ where: { id }, data }) : existing;
  if (revised) {
    // A lower total can be covered by what was already paid.
    updated = await refreshInvoiceBalance(db, id, {
      actorId: actor.userId,
      now,
      event: { type: "REVISED", reason: input.revisionReason, previousTotal: existing.total, previousCurrency: existing.currency },
    });
  }
  if (input.status !== undefined) updated = await changeStatus(db, actor, updated, input.status, now);
  // Moving the due date also moves an open invoice in or out of OVERDUE.
  const status = openStatusAt(updated, now);
  if (status !== updated.status) updated = await db.invoice.update({ where: { id }, data: { status } });
  return { previous: existing, updated };
};

const openStatusAt = ({ status, dueAt }: Pick<InvoiceRow, "status" | "dueAt">, now: Date): InvoiceStatusValue =>
  isInvoiceOverdue({ status, dueAt }, now) ? "OVERDUE" : status;

const assertRevisable = (existing: InvoiceRow, input: UpdateInvoiceInput, amounts: Partial<InvoiceRow>) => {
  if (!isOpenStatus(existing.status)) {
    throw new DomainError("INVOICE_LOCKED", "A paid or void invoice cannot be changed; use a credit note", 409);
  }
  if (!input.revisionReason) {
    throw new DomainError("INVOICE_ISSUED", "An issued invoice can only be changed with a revision reason", 409);
  }
  const settled = existing.paid + existing.credited;
  if (settled > 0 && (amounts.currency ?? existing.currency) !== existing.currency) {
    throw new DomainError("INVOICE_HAS_PAYMENTS", "The currency cannot change once the invoice has payments or credit notes", 409);
  }
  if ((amounts.total ?? existing.total) < settled) {
    throw new DomainError("TOTAL_BELOW_PAID", "The total cannot be lower than what was already paid or credited", 409);
  }
};

const invalidStatusChange = (from: string, to: string) =>
  new DomainError("INVALID_STATUS_CHANGE", `An invoice cannot change from ${from} to ${to}`, 409);

/** Applies a requested status to an invoice whose lock the caller holds. */
const changeStatus = async (tx: DbTx, actor: InvoiceActor, invoice: InvoiceRow, next: InvoiceStatusValue, now: Date): Promise<InvoiceRow> => {
  const from = invoice.status;
  if (next === from) return invoice;
  if (from === "VOID" || next === "VOID" || next === "DRAFT") throw invalidStatusChange(from, next);

  let current = invoice;
  if (from === "DRAFT") {
    current = await tx.invoice.update({ where: { id: invoice.id }, data: { status: next === "PAID" ? "SENT" : next } });
    await recordInvoiceEvent(tx, current, "ISSUED", { actorId: actor.userId });
  }
  if (next === "PAID") {
    const amount = balanceDue(current);
    if (amount > 0) return (await insertManualPayment(tx, actor, current, { amount, paidAt: now, method: "other" }, now)).invoice;
    const paid = await tx.invoice.update({ where: { id: invoice.id }, data: { status: "PAID", paidAt: now } });
    await recordInvoiceEvent(tx, paid, "PAID", { actorId: actor.userId });
    return paid;
  }
  if (from === "PAID") {
    current = await removeManualPayments(tx, actor, invoice);
    if (current.status === "PAID" && current.total > 0) throw invalidStatusChange(from, next);
  }
  return tx.invoice.update({ where: { id: invoice.id }, data: { status: next, paidAt: null } });
};

/**
 * Drafts can be deleted. An issued invoice is voided instead, so its number
 * stays accounted for; /api/v1 may still delete one that has no payments, as
 * its first release allowed.
 */
export const deleteInvoice = async (db: Db, actor: InvoiceActor, id: string): Promise<void> => {
  const existing = await db.$transaction(async (tx) => {
    const invoice = await lockInvoiceInScope(tx, actor, id);
    if (invoice.status !== "DRAFT" && actor.source !== "api-v1") {
      throw new DomainError("INVOICE_NOT_DRAFT", "Only drafts can be deleted; void an issued invoice instead", 409);
    }
    const hasRecords = (await tx.payment.count({ where: { invoiceId: id } })) + (await tx.creditNote.count({ where: { invoiceId: id } }));
    if (hasRecords > 0) throw new DomainError("INVOICE_HAS_PAYMENTS", "The invoice has payments or credit notes", 409);
    // The client can still pay on a page that was opened; the payment would have nowhere to go.
    if ((await tx.paymentAttempt.count({ where: { invoiceId: id } })) > 0) {
      throw new DomainError("INVOICE_HAS_PAYMENTS", "An online payment was started for this invoice; void it instead", 409);
    }
    await tx.invoice.delete({ where: { id } });
    if (invoice.organizationId) {
      await publish(tx, invoice.organizationId, [
        { id: `evt_deleted_${id}`, webhook: { type: "invoice.deleted", data: { invoice: webhookInvoice(invoice) } } },
      ]);
    }
    return invoice;
  });
  void captureServerEvent("invoice_deleted", { invoiceId: id });
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action: AuditAction.INVOICE_DELETE,
    entity: AuditEntity.INVOICE,
    entityId: id,
    details: auditDetails(existing, actor.source),
    ipAddress: actor.ipAddress,
  });
};

/** A new draft with the same content and payment term, dated today. */
export const duplicateInvoice = async (db: Db, actor: InvoiceActor, id: string, now = new Date()): Promise<InvoiceRow> => {
  const source = await db.invoice.findFirst({ where: { id, ...invoiceScope(actor) } });
  if (!source) throw notFoundError("Invoice");
  const dueAt = source.dueAt ? new Date(now.getTime() + Math.max(0, source.dueAt.getTime() - source.issuedAt.getTime())) : null;
  return createInvoice(
    db,
    actor,
    {
      ...readDocumentContent(source),
      client: source.client,
      clientId: source.clientId,
      notes: source.notes,
      issuedAt: now,
      dueAt: dueAt?.toISOString() ?? null,
    },
    { duplicatedFrom: source.id },
  );
};
