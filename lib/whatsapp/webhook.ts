import { createHmac, timingSafeEqual } from "node:crypto";

import type { Db } from "@/lib/db";
import { applyReminderFeedback } from "@/lib/reminders/feedback";

type Env = Record<string, string | undefined>;

const same = (left: string, right: string) => {
  const [a, b] = [Buffer.from(left), Buffer.from(right)];
  return a.length === b.length && timingSafeEqual(a, b);
};

/** Meta's one-time check when the webhook is set up: echo the challenge if the token is ours. */
export const verifySubscription = (query: URLSearchParams, env: Env = process.env): string | null => {
  const expected = env.WHATSAPP_VERIFY_TOKEN?.trim();
  if (!expected || query.get("hub.mode") !== "subscribe" || !same(query.get("hub.verify_token") ?? "", expected)) return null;
  return query.get("hub.challenge");
};

/** `X-Hub-Signature-256`: HMAC-SHA256 of the raw body with the app secret. */
export const isWhatsAppSignatureValid = (body: string, signature: string | null, env: Env = process.env): boolean => {
  const secret = env.WHATSAPP_APP_SECRET?.trim();
  if (!secret || !signature) return false;
  return same(signature, `sha256=${createHmac("sha256", secret).update(body, "utf8").digest("hex")}`);
};

type Status = { id?: unknown; status?: unknown; errors?: Array<{ code?: unknown; title?: unknown }> };
type Payload = { entry?: Array<{ changes?: Array<{ value?: { statuses?: Status[] } }> }> };

/** "Sent" only means that Meta took the message; a wrong number is reported here. */
export const handleWhatsAppStatuses = async (db: Db, payload: Payload, now = new Date()): Promise<number> => {
  const statuses = (payload.entry ?? []).flatMap(({ changes }) => (changes ?? []).flatMap(({ value }) => value?.statuses ?? []));
  let matched = 0;
  for (const { id, status, errors } of statuses) {
    if (typeof id !== "string" || !["delivered", "read", "failed"].includes(String(status))) continue;
    const found = await db.$transaction((tx) =>
      applyReminderFeedback(tx, {
        providerRef: id,
        feedback: status === "failed" ? "undeliverable" : "delivered",
        errorCode: errors?.[0]?.code ? `whatsapp_${String(errors[0].code)}` : "whatsapp_failed",
        message: typeof errors?.[0]?.title === "string" ? errors[0].title : undefined,
        at: now,
      }),
    );
    if (found) matched += 1;
  }
  return matched;
};
