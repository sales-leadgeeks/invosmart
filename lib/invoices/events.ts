import type { Prisma } from "@prisma/client";

import type { DbTx, InvoiceRow } from "@/lib/db";
import { publish, type WorkspaceEvent } from "@/lib/events/publish";
import { toMajorUnits } from "@/lib/money";
import type { WebhookEventType } from "@/lib/webhooks/events";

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
  | "OVERDUE"
  | "VOIDED";

type EventData = Record<string, Prisma.InputJsonValue | null | undefined>;

/** Events other systems hear about. Emails and reminders are only history. */
const WEBHOOKS: Partial<Record<InvoiceEventType, WebhookEventType>> = {
  CREATED: "invoice.created",
  ISSUED: "invoice.issued",
  REVISED: "invoice.revised",
  PAYMENT_RECORDED: "payment.recorded",
  PAYMENT_REMOVED: "payment.removed",
  REFUNDED: "payment.refunded",
  CREDITED: "credit_note.created",
  PAID: "invoice.paid",
  REOPENED: "invoice.reopened",
  OVERDUE: "invoice.overdue",
  VOIDED: "invoice.voided",
};

/** The invoice in a webhook: enough to act on; the items are at /api/v1/invoices/{id}. Amounts are in major units, as in /api/v1. */
export const webhookInvoice = (invoice: InvoiceRow): Prisma.InputJsonObject => {
  const major = (amount: number) => toMajorUnits(amount, invoice.currency);
  return {
    id: invoice.id,
    number: invoice.number,
    status: invoice.status,
    client: invoice.client,
    clientId: invoice.clientId,
    currency: invoice.currency,
    total: major(invoice.total),
    paid: major(invoice.paid),
    credited: major(invoice.credited),
    balance: major(Math.max(0, invoice.status === "VOID" ? 0 : invoice.total - invoice.paid - invoice.credited)),
    issuedAt: invoice.issuedAt.toISOString(),
    dueAt: invoice.dueAt?.toISOString() ?? null,
    paidAt: invoice.paidAt?.toISOString() ?? null,
  };
};

const webhookOf = (invoice: InvoiceRow, type: InvoiceEventType, data: EventData): WorkspaceEvent["webhook"] => {
  const event = WEBHOOKS[type];
  if (!event) return undefined;
  const { amount, ...details } = data;
  const money = typeof amount === "number" ? { amount: toMajorUnits(amount, invoice.currency) } : {};
  const extra = Object.fromEntries(Object.entries({ ...details, ...money }).filter(([, value]) => value !== undefined && value !== null)) as Prisma.InputJsonObject;
  return {
    type: event,
    data: {
      invoice: webhookInvoice(invoice),
      ...(event.startsWith("payment.") ? { payment: extra } : event === "credit_note.created" ? { creditNote: extra } : {}),
      ...(event === "invoice.revised" || event === "invoice.voided" ? { reason: data.reason ?? null } : {}),
    },
  };
};

const notificationOf = (invoice: InvoiceRow, type: InvoiceEventType, data: EventData, actorId: string | null): WorkspaceEvent["notification"] => {
  const shared = { href: `/app/invoices/${invoice.id}`, exceptUserId: actorId };
  const about = { number: invoice.number, client: invoice.client, currency: invoice.currency };
  const amount = typeof data.amount === "number" ? data.amount : 0;
  // A payment without an actor came from the client through a payment provider.
  if (type === "PAYMENT_RECORDED" && !actorId) return { ...shared, type: "paymentReceived", data: { ...about, amount } };
  if (type === "REFUNDED") return { ...shared, type: "paymentRefunded", data: { ...about, amount } };
  if (type === "OVERDUE") return { ...shared, type: "invoiceOverdue", data: { ...about, amount: invoice.total - invoice.paid - invoice.credited } };
  return undefined;
};

type RecordOptions = { actorId?: string | null } & EventData;

/**
 * Adds to the invoice's history and publishes what others should know. Pass the
 * invoice as it is after the change, inside the transaction of the change.
 */
export const recordInvoiceEvent = async (tx: DbTx, invoice: InvoiceRow, type: InvoiceEventType, { actorId = null, ...data }: RecordOptions = {}): Promise<void> => {
  const { id, createdAt } = await tx.invoiceEvent.create({ data: { invoiceId: invoice.id, type, actorId, data: data as Prisma.InputJsonObject } });
  if (!invoice.organizationId) return;
  await publish(tx, invoice.organizationId, [
    { id: `evt_${id}`, at: createdAt, webhook: webhookOf(invoice, type, data), notification: notificationOf(invoice, type, data, actorId) },
  ]);
};

/** More than this at once, for example after a long holiday, become one notification. */
const MAX_SINGLE_OVERDUE = 5;

/** The same for many invoices of one workspace that became overdue, in a few queries. */
export const recordOverdue = async (tx: DbTx, organizationId: string, invoices: InvoiceRow[], now: Date): Promise<void> => {
  const events = await tx.invoiceEvent.createManyAndReturn({ data: invoices.map(({ id }) => ({ invoiceId: id, type: "OVERDUE", data: {} })) });
  const byInvoice = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  const single = invoices.length <= MAX_SINGLE_OVERDUE;
  await publish(tx, organizationId, [
    ...events.map(({ id, invoiceId }): WorkspaceEvent => {
      const invoice = byInvoice.get(invoiceId)!;
      return {
        id: `evt_${id}`,
        at: now,
        webhook: webhookOf(invoice, "OVERDUE", {}),
        notification: single ? notificationOf(invoice, "OVERDUE", {}, null) : undefined,
      };
    }),
    ...(single
      ? []
      : [{ id: `overdue_${events[0].id}`, notification: { type: "invoicesOverdue" as const, href: "/app/invoices?status=OVERDUE", data: { count: invoices.length } } }]),
  ]);
};
