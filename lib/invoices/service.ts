import type { Prisma } from "@prisma/client";
import type { z } from "zod";

import { AuditAction, AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import type { Db, DbTx, InvoiceRow } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { getStatusSideEffects, isInvoiceOverdue } from "@/lib/invoices";
import { assertClientInScope, documentColumns, readDocumentContent, readLineItems } from "@/lib/invoices/documents";
import { lockInvoice } from "@/lib/payments/settlement";
import { nextDocumentNumber, numberingScope } from "@/lib/numbering";
import { parseInvoiceStatus, type InvoiceFormSchema, type InvoiceStatusValue } from "@/lib/schemas";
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
};

/** Inserts an invoice inside the caller's transaction. Use `createInvoice` unless you have one. */
export const insertInvoice = async (
  tx: DbTx,
  actor: InvoiceActor,
  { status = "DRAFT", issuedAt = new Date(), ...content }: CreateInvoiceInput,
): Promise<InvoiceRow> => {
  await assertClientInScope(tx, invoiceScope(actor), content.clientId);
  const defaults = await getDocumentDefaults(tx, actor.organizationId);
  const number = await nextDocumentNumber(tx, {
    scope: numberingScope(actor),
    kind: "invoice",
    date: issuedAt,
    timeZone: defaults.timeZone,
  });
  return tx.invoice.create({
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

const findInvoice = async (db: DbTx, actor: InvoiceActor, id: string): Promise<InvoiceRow> => {
  const invoice = await db.invoice.findFirst({ where: { id, ...invoiceScope(actor) } });
  if (!invoice) throw notFoundError("Invoice");
  return invoice;
};

const resolveStatus = (status: InvoiceStatusValue, dueAt: Date | null, now: Date): InvoiceStatusValue =>
  isInvoiceOverdue({ status, dueAt }, now) ? "OVERDUE" : status;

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
  // The scope check comes first, so another workspace's row is never locked. The
  // lock then keeps a payment webhook from settling the invoice in between.
  await findInvoice(db, actor, id);
  await lockInvoice(db, id);
  const existing = await findInvoice(db, actor, id);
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

  const previousStatus = parseInvoiceStatus(existing.status);
  if (previousStatus !== "DRAFT" && !input.revisionReason && issuedContentChanged(existing, input, amounts as Partial<InvoiceRow>)) {
    throw new DomainError("INVOICE_ISSUED", "An issued invoice can only be changed with a revision reason", 409);
  }
  const dueAt = input.dueAt === undefined ? existing.dueAt : input.dueAt ? new Date(input.dueAt) : null;
  const status = resolveStatus(input.status ?? previousStatus, dueAt, now);
  const data: Prisma.InvoiceUncheckedUpdateInput = {
    ...amounts,
    ...(input.client === undefined ? {} : { client: input.client }),
    ...(input.clientId === undefined ? {} : { clientId: input.clientId }),
    ...(input.notes === undefined ? {} : { notes: input.notes }),
    ...(input.issuedAt === undefined ? {} : { issuedAt: input.issuedAt }),
    ...(input.status === undefined ? {} : getStatusSideEffects(previousStatus, input.status, now)),
    dueAt,
    status,
  };
  return { previous: existing, updated: await db.invoice.update({ where: { id: existing.id }, data }) };
};

export const deleteInvoice = async (db: DbTx, actor: InvoiceActor, id: string): Promise<void> => {
  const existing = await findInvoice(db, actor, id);
  const { count } = await db.invoice.deleteMany({ where: { id, ...invoiceScope(actor) } });
  if (count === 0) throw new DomainError("INVOICE_NOT_FOUND", "Invoice not found", 404);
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
