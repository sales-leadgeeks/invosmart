/** Events a customer can subscribe an endpoint to. Documented in docs/API.md. */
export const WEBHOOK_EVENTS = [
  "invoice.created",
  "invoice.issued",
  "invoice.revised",
  "invoice.paid",
  "invoice.reopened",
  "invoice.overdue",
  "invoice.voided",
  "invoice.deleted",
  "payment.recorded",
  "payment.removed",
  "payment.refunded",
  "credit_note.created",
  "quote.sent",
  "quote.accepted",
  "quote.declined",
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number];

/** Sent only by "Send test event". */
export const TEST_EVENT = "webhook.test";
