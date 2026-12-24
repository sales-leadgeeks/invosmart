import { Resend, type WebhookEventPayload } from "resend";

export type ResendWebhookHeaders = {
  id: string;
  timestamp: string;
  signature: string;
};

/** Verify the raw request body with Resend's Standard Webhooks signature. */
export const verifyResendWebhook = (payload: string, headers: Partial<ResendWebhookHeaders>): WebhookEventPayload => {
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) throw new Error("RESEND_WEBHOOK_SECRET is not configured");
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) throw new Error("Missing Resend webhook signature headers");
  // Verification is local; the SDK only insists on some API key to be constructed.
  return new Resend("unused").webhooks.verify({ webhookSecret, payload, headers: { id, timestamp, signature } });
};
