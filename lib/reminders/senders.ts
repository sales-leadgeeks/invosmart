import type { Db } from "@/lib/db";
import { buildInvoiceEmail, invoiceEmailContent } from "@/lib/email/invoice-email";
import { sendEmail } from "@/lib/email/send";
import { createTranslator } from "@/lib/i18n/core";
import { createFormatter } from "@/lib/i18n/format";
import { documentLocale, documentTimeZone, issuerOf } from "@/lib/invoices/issuer";
import { balanceDue } from "@/lib/invoices/ledger";
import type { InvoiceDocument } from "@/lib/invoices/pdf";
import { invoiceLinks } from "@/lib/invoices/send";
import { formatMoney } from "@/lib/money";
import { decryptWorkspaceSecret } from "@/lib/team/secrets";
import { sendSlackWebhook } from "@/lib/team/slack";
import { sendWhatsAppTemplate, toWhatsAppNumber, whatsAppConfig } from "@/lib/whatsapp/client";

import type { ReminderChannel } from "./channels";

/** `skipped`: nothing went wrong, but there is nobody or nothing to send to. */
export type SendResult = { ok: true; providerRef: string } | { ok: false; code: string; message: string; retryable: boolean; skipped?: boolean };

export type ReminderMessage = { db: Db; invoice: InvoiceDocument; organizationId: string; occurrenceKey: string; idempotencyKey: string; attempt: number };

export type ReminderSender = (message: ReminderMessage) => Promise<SendResult>;

const skip = (code: string, message: string): SendResult => ({ ok: false, skipped: true, retryable: false, code, message });

const sendByEmail: ReminderSender = async ({ invoice, occurrenceKey, idempotencyKey, attempt }) => {
  const client = invoice.client_rel;
  const recipient = client?.email?.trim().toLowerCase() ?? "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) return skip("missing_recipient", "The client has no email address");
  if (client?.emailProblem) return skip(`recipient_${client.emailProblem}`, "Earlier email to this address did not arrive");
  const result = await sendEmail({
    to: recipient,
    ...buildInvoiceEmail({ kind: "reminder", ...invoiceEmailContent(invoice), ...invoiceLinks(invoice) }),
    tags: [
      { name: "invoice_id", value: invoice.id },
      { name: "reminder_occurrence", value: occurrenceKey },
      { name: "reminder_attempt", value: String(attempt) },
    ],
    idempotencyKey,
  });
  if (result.ok) return { ok: true, providerRef: result.messageId };
  return {
    ok: false,
    code: result.code === "not_configured" ? "email_not_configured" : result.statusCode ? `resend_http_${result.statusCode}` : "resend_error",
    message: result.reason,
    retryable: result.retryable,
  };
};

const sendByWhatsApp: ReminderSender = async ({ invoice }) => {
  const config = whatsAppConfig();
  if (!config) return skip("whatsapp_not_configured", "WhatsApp is not configured");
  const phone = toWhatsAppNumber(invoice.client_rel?.phone);
  if (!phone) return skip("missing_phone", "The client has no valid phone number");
  const locale = documentLocale(invoice);
  const format = createFormatter(locale, documentTimeZone(invoice));
  const result = await sendWhatsAppTemplate(config, {
    to: phone,
    language: locale,
    // The placeholders of the approved template, in order (docs/INTEGRATIONS.md).
    parameters: [
      invoice.client_rel?.name || invoice.client,
      invoice.number,
      issuerOf(invoice).name,
      formatMoney(balanceDue(invoice), invoice.currency),
      invoice.dueAt ? format.longDate(invoice.dueAt) : "-",
      invoiceLinks(invoice).paymentUrl,
    ],
  });
  return result.ok ? { ok: true, providerRef: result.messageId } : { ok: false, code: result.code, message: result.message, retryable: result.retryable };
};

/** Slack reads <, > and & as markup: a client named "<!channel>" would alert everyone. */
const escapeSlack = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Tells the team, in the workspace's document language, that a client is being reminded. */
const sendToSlack: ReminderSender = async ({ db, invoice, organizationId, occurrenceKey, idempotencyKey }) => {
  const endpoint = await db.workspaceNotificationEndpoint.findFirst({
    where: { organizationId, type: "SLACK", enabled: true },
    select: { secretCiphertext: true },
  });
  if (!endpoint) return skip("slack_not_configured", "Slack is not connected");
  let webhookUrl: string;
  try {
    webhookUrl = decryptWorkspaceSecret(endpoint.secretCiphertext);
  } catch {
    return { ok: false, code: "slack_invalid_config", message: "The stored Slack address cannot be read", retryable: false };
  }
  const locale = documentLocale({ organization: invoice.organization });
  const text = createTranslator(locale)("slack.reminder", {
    number: invoice.number,
    client: escapeSlack(invoice.client),
    amount: formatMoney(balanceDue(invoice), invoice.currency),
    date: invoice.dueAt ? createFormatter(locale, documentTimeZone(invoice)).date(invoice.dueAt) : "-",
  });
  const result = await sendSlackWebhook(
    { text, blocks: [{ type: "section", text: { type: "mrkdwn", text } }], metadata: { event_type: "invoice_reminder", event_payload: { occurrenceKey } } },
    // The caller owns the retries; more than one attempt here would multiply them.
    { webhookUrl, maxAttempts: 1 },
  );
  return result.ok
    ? { ok: true, providerRef: `slack:${idempotencyKey}` }
    : { ok: false, code: `slack_${result.code}`, message: result.message, retryable: result.retryable };
};

export const REMINDER_SENDERS: Record<ReminderChannel, ReminderSender> = { EMAIL: sendByEmail, WHATSAPP: sendByWhatsApp, SLACK: sendToSlack };
