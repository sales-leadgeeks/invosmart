import { createHmac, randomBytes } from "node:crypto";

/**
 * Standard Webhooks 1.0 signatures (standardwebhooks.com), so customers can
 * verify them with an existing library: HMAC-SHA256 over "id.timestamp.body",
 * keyed with the bytes behind "whsec_".
 */
const PREFIX = "whsec_";

export const createWebhookSecret = (): string => `${PREFIX}${randomBytes(32).toString("base64")}`;

export const signWebhook = (secret: string, id: string, timestamp: number, body: string): string =>
  `v1,${createHmac("sha256", Buffer.from(secret.slice(PREFIX.length), "base64")).update(`${id}.${timestamp}.${body}`).digest("base64")}`;

/** One signature per secret: during a rotation the receiver may still know the old one only. */
export const webhookHeaders = (secrets: string[], id: string, body: string, now = new Date()): Record<string, string> => {
  const timestamp = Math.floor(now.getTime() / 1000);
  return {
    "content-type": "application/json",
    "user-agent": "InvoSmart-Webhooks/1.0",
    "webhook-id": id,
    "webhook-timestamp": String(timestamp),
    "webhook-signature": secrets.map((secret) => signWebhook(secret, id, timestamp, body)).join(" "),
  };
};
