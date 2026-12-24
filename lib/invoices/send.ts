import { appUrl } from "@/lib/app-url";
import { AuditAction, AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import { assertMayEmailClients } from "@/lib/auth/confirmed-email";
import type { Db } from "@/lib/db";
import { buildInvoiceEmail, invoiceEmailContent } from "@/lib/email/invoice-email";
import { isEmailConfigured, sendEmail } from "@/lib/email/send";
import { DomainError, notFoundError } from "@/lib/errors";
import {
  appendInvoiceDeliveryLog,
  buildInvoiceShareUrl,
  createInvoiceShareToken,
  getInvoiceEmailRetryState,
  getNextEmailRetryAt,
  type InvoiceDeliveryLogEntry,
} from "@/lib/invoice-delivery";
import { documentRelations } from "@/lib/invoices/issuer";
import { recordInvoiceEvent } from "@/lib/invoices/events";
import { lockInvoiceInScope } from "@/lib/invoices/ledger";
import { invoiceScope, type InvoiceActor } from "@/lib/invoices/service";

export type SendInvoiceResult =
  | { ok: true; messageId: string; attempt: number }
  /** The provider did not take the email; `retryAt` is when another try makes sense. */
  | { ok: false; attempt: number; retryable: boolean; retryAt: string | null };

const isEmailAddress = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 320;

/** An invoice link works at least this long, and as long after the due date. */
const LINK_SECONDS = 30 * 24 * 60 * 60;

/** For links a client follows at once, such as those on their portal. */
export const invoiceSharePath = (invoiceId: string): string => {
  const { pathname, search } = new URL(buildInvoiceShareUrl(appUrl("/"), invoiceId, createInvoiceShareToken(invoiceId)));
  return `${pathname}${search}`;
};

/** The public links of an invoice: to read it, and to go straight to payment. */
export const invoiceLinks = ({ id, dueAt }: { id: string; dueAt: Date | null }, now = new Date()) => {
  const untilDue = dueAt ? Math.max(0, Math.ceil((dueAt.getTime() - now.getTime()) / 1000)) : 0;
  const viewUrl = buildInvoiceShareUrl(appUrl("/"), id, createInvoiceShareToken(id, untilDue + LINK_SECONDS));
  const paymentUrl = new URL(viewUrl);
  paymentUrl.searchParams.set("action", "pay");
  return { viewUrl, paymentUrl: paymentUrl.toString() };
};

/**
 * Emails an invoice to `to`, or to its client. A draft is issued once the
 * provider has accepted the email, and stays a draft otherwise.
 */
export const sendInvoice = async (db: Db, actor: InvoiceActor, id: string, to?: string): Promise<SendInvoiceResult> => {
  const invoice = await db.invoice.findFirst({ where: { id, ...invoiceScope(actor) }, include: documentRelations });
  if (!invoice) throw notFoundError("Invoice");
  if (invoice.status === "VOID") throw new DomainError("INVOICE_VOID", "A void invoice cannot be sent", 409);
  const recipient = to?.trim().toLowerCase() || invoice.client_rel?.email || "";
  if (!isEmailAddress(recipient)) throw new DomainError("INVALID_RECIPIENT", "A valid recipient email is required", 400, "to");
  if (!isEmailConfigured()) throw new DomainError("EMAIL_NOT_CONFIGURED", "Email is not configured", 503);
  await assertMayEmailClients(db, actor.userId);

  const state = getInvoiceEmailRetryState(invoice.emailLog, recipient);
  if (state.exhausted) throw new DomainError("EMAIL_FAILED_PERMANENTLY", "The provider keeps refusing this recipient", 409);
  if (state.retryAt && new Date(state.retryAt) > new Date()) {
    return { ok: false, attempt: state.nextAttempt - 1, retryable: true, retryAt: state.retryAt };
  }

  const attempt = state.nextAttempt;
  const email = buildInvoiceEmail({ kind: "invoice", ...invoiceEmailContent(invoice), ...invoiceLinks(invoice) });
  const result = await sendEmail({
    to: recipient,
    ...email,
    tags: [
      { name: "invoice_id", value: invoice.id },
      { name: "invoice_attempt", value: String(attempt) },
    ],
    idempotencyKey: `invoice-email-${invoice.id}-${attempt}-${recipient}`,
  });
  const now = new Date();
  const retryAt = !result.ok && result.retryable ? getNextEmailRetryAt(attempt, now) : null;
  const entry: InvoiceDeliveryLogEntry = result.ok
    ? { to: recipient, status: "accepted", attempt, acceptedAt: now.toISOString(), providerStatus: "accepted", messageId: result.messageId }
    : {
        to: recipient,
        status: "failed",
        attempt,
        failedAt: now.toISOString(),
        providerStatus: result.code === "rejected" ? "provider_rejected" : result.statusCode ? `http_${result.statusCode}` : "send_error",
        error: result.reason,
        retryable: result.retryable,
        ...(retryAt ? { nextRetryAt: retryAt } : {}),
      };

  await db.$transaction(async (tx) => {
    // Read again under the lock: a delivery webhook may have written the log.
    const current = await lockInvoiceInScope(tx, actor, id);
    const issue = result.ok && current.status === "DRAFT";
    const updated = await tx.invoice.update({
      where: { id },
      data: {
        emailLog: appendInvoiceDeliveryLog(current.emailLog, entry),
        ...(result.ok ? { emailedAt: now } : {}),
        ...(issue ? { status: "SENT" } : {}),
      },
    });
    if (issue) await recordInvoiceEvent(tx, updated, "ISSUED", { actorId: actor.userId });
    if (result.ok) await recordInvoiceEvent(tx, updated, "EMAILED", { actorId: actor.userId, to: recipient });
  });
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action: result.ok ? AuditAction.INVOICE_EMAIL_ACCEPTED : "INVOICE_EMAIL_FAILED",
    entity: AuditEntity.INVOICE,
    entityId: id,
    details: result.ok
      ? { to: recipient, messageId: result.messageId, attempt, source: actor.source }
      : { to: recipient, attempt, error: result.reason, retryable: result.retryable, retryAt, source: actor.source },
    ipAddress: actor.ipAddress,
  });
  return result.ok ? { ok: true, messageId: result.messageId, attempt } : { ok: false, attempt, retryable: result.retryable, retryAt };
};
