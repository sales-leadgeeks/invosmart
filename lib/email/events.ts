import { AuditAction, AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import type { Db, DbTx } from "@/lib/db";
import {
  applyInvoiceDeliveryStatusUpdate,
  normalizeResendEventStatus,
  type InvoiceDeliveryStatus,
} from "@/lib/invoice-delivery";
import { lockInvoice } from "@/lib/payments/locks";

import { applyReminderFeedback, updateClientEmailHealth } from "@/lib/reminders/feedback";

type ResendEventData = {
  email_id?: unknown;
  message_id?: unknown;
  to?: unknown;
  tags?: unknown;
  created_at?: unknown;
  failed?: { reason?: unknown };
  bounce?: { message?: unknown; type?: unknown; subType?: unknown };
  suppressed?: { message?: unknown; type?: unknown };
};

export type ResendEvent = { type?: unknown; created_at?: unknown; data?: ResendEventData };

const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() ? value.trim() : undefined);

const errorOf = (type: string, data: ResendEventData): string | undefined => {
  if (type === "email.failed") return text(data.failed?.reason);
  if (type === "email.bounced") return text(data.bounce?.message) ?? ([text(data.bounce?.type), text(data.bounce?.subType)].filter(Boolean).join("/") || undefined);
  if (type === "email.suppressed") return text(data.suppressed?.message) ?? text(data.suppressed?.type);
  return undefined;
};

const tagsOf = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});

const AUDIT_ACTIONS: Partial<Record<InvoiceDeliveryStatus, AuditAction>> = {
  accepted: AuditAction.INVOICE_EMAIL_ACCEPTED,
  sent: AuditAction.INVOICE_EMAIL_ACCEPTED,
  delivered: AuditAction.INVOICE_EMAIL_DELIVERED,
  delayed: AuditAction.INVOICE_EMAIL_DELAYED,
  failed: AuditAction.INVOICE_EMAIL_FAILED,
  bounced: AuditAction.INVOICE_EMAIL_BOUNCED,
  complained: AuditAction.INVOICE_EMAIL_COMPLAINED,
  suppressed: AuditAction.INVOICE_EMAIL_SUPPRESSED,
};

const UNDELIVERABLE: InvoiceDeliveryStatus[] = ["failed", "bounced", "complained", "suppressed"];

/** Emails sent before messages carried tags are found by the message id in the invoice's log. */
const findInvoiceByMessage = async (tx: DbTx, messageIds: string[]): Promise<string | undefined> => {
  for (const messageId of messageIds) {
    const [row] = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Invoice" WHERE "emailLog" @> ${JSON.stringify([{ messageId }])}::jsonb LIMIT 1`;
    if (row) return row.id;
  }
  return undefined;
};

export type ResendEventResult = { ignored: true } | { matched: boolean; status: InvoiceDeliveryStatus; duplicate?: boolean };

/** Applies one verified event: to the reminder or invoice it is about, and to the client's address. */
export const handleResendEvent = async (db: Db, event: ResendEvent, eventId: string | undefined, now = new Date()): Promise<ResendEventResult> => {
  const type = text(event.type);
  const status = normalizeResendEventStatus(type);
  const data = event.data;
  if (!type || !status || !data) return { ignored: true };

  const messageIds = [text(data.email_id), text(data.message_id)].filter((id): id is string => id !== undefined);
  const recipient = text(Array.isArray(data.to) ? data.to[0] : data.to);
  const tags = tagsOf(data.tags);
  const error = errorOf(type, data);

  return db.$transaction(async (tx) => {
    let matched = false;
    if (status === "delivered" || UNDELIVERABLE.includes(status)) {
      for (const providerRef of messageIds) {
        matched ||= await applyReminderFeedback(tx, {
          providerRef,
          feedback: status === "delivered" ? "delivered" : "undeliverable",
          errorCode: `email_${status}`,
          message: error,
          at: now,
        });
      }
    }

    const quoteId = text(tags.quote_id);
    const invoiceId = quoteId ? undefined : (text(tags.invoice_id) ?? (await findInvoiceByMessage(tx, messageIds)));
    // The log is read, changed and written back, so events must take turns.
    if (invoiceId) await lockInvoice(tx, invoiceId);
    const invoice = invoiceId ? await tx.invoice.findUnique({ where: { id: invoiceId }, include: { client_rel: true } }) : null;
    let duplicate = false;
    if (invoice && !matched) {
      const update = applyInvoiceDeliveryStatusUpdate(invoice.emailLog, {
        status,
        recipient,
        messageId: messageIds[0],
        alternateMessageId: messageIds[1],
        providerStatus: type,
        providerEventId: eventId,
        occurredAt: text(data.created_at) ?? text(event.created_at),
        error,
        retryable: status === "delayed",
      });
      ({ matched, duplicate } = update);
      if (matched && !duplicate) {
        await tx.invoice.update({ where: { id: invoice.id }, data: { emailLog: update.entries } });
        void logAuditEvent({
          tenantId: invoice.organizationId,
          action: AUDIT_ACTIONS[status] ?? `INVOICE_EMAIL_${status.toUpperCase()}`,
          entity: AuditEntity.INVOICE,
          entityId: invoice.id,
          details: { provider: "resend", event: type, eventId, messageId: messageIds[0], status, recipient },
        });
      }
    }

    const client = invoice?.client_rel ?? (quoteId ? (await tx.quote.findUnique({ where: { id: quoteId }, include: { client_rel: true } }))?.client_rel : null);
    if (client) {
      matched = true;
      await updateClientEmailHealth(tx, client, { status, recipient, permanent: !/transient|temporary/i.test(text(data.bounce?.type) ?? "") });
    }
    return { matched, status, ...(duplicate ? { duplicate } : {}) };
  });
};
