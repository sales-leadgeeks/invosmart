import type { Db } from "@/lib/db";
import { publish } from "@/lib/events/publish";
import { safeRequest } from "@/lib/net/safe-request";
import { decryptWorkspaceSecret } from "@/lib/team/secrets";

import { webhookHeaders } from "./signature";

const MINUTE = 60_000;
/** Waits between attempts: 1 minute to 1 day, about three days in total. */
export const RETRY_DELAYS_MS = [1, 5, 30, 2 * 60, 6 * 60, 12 * 60, 24 * 60, 24 * 60].map((minutes) => minutes * MINUTE);
export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;

const TIMEOUT_MS = 15_000;
/** Longer than any request, so a delivery comes back only if its worker died. */
const LEASE_MS = 2 * MINUTE;
const CONCURRENCY = 10;
const DEFAULT_LIMIT = 100;

export type WebhookRunSummary = { claimed: number; succeeded: number; retried: number; failed: number; disabled: number };

type Attempt = { ok: true; status: number } | { ok: false; status: number | null; error: string; gone: boolean; retryAfterMs: number };

const retryAfter = (header: string | string[] | undefined): number => {
  const seconds = Number(Array.isArray(header) ? header[0] : header);
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1_000, RETRY_DELAYS_MS.at(-1)!) : 0;
};

type Claimed = { id: string; eventId: string; payload: unknown; endpoint: { url: string; secretCiphertext: string; previousSecretCiphertext: string | null; previousSecretExpiresAt: Date | null } };

const send = async ({ eventId, payload, endpoint }: Claimed, now: Date): Promise<Attempt> => {
  try {
    const secrets = [decryptWorkspaceSecret(endpoint.secretCiphertext)];
    if (endpoint.previousSecretCiphertext && endpoint.previousSecretExpiresAt && endpoint.previousSecretExpiresAt > now) {
      secrets.push(decryptWorkspaceSecret(endpoint.previousSecretCiphertext));
    }
    const body = JSON.stringify(payload);
    const { status, headers } = await safeRequest(endpoint.url, {
      method: "POST",
      headers: webhookHeaders(secrets, eventId, body, now),
      body,
      timeoutMs: TIMEOUT_MS,
      maxBytes: 100_000,
    });
    if (status >= 200 && status < 300) return { ok: true, status };
    return { ok: false, status, error: `HTTP ${status}`, gone: status === 410, retryAfterMs: retryAfter(headers["retry-after"]) };
  } catch (error) {
    const message = error instanceof Error ? (error.name === "TimeoutError" || error.name === "AbortError" ? "Timed out" : error.message) : String(error);
    return { ok: false, status: null, error: message.slice(0, 200), gone: false, retryAfterMs: 0 };
  }
};

/** Stops an endpoint that is gone or has failed for days, and tells the people who can fix it. */
const disableEndpoint = (db: Db, endpointId: string, reason: "gone" | "failing") =>
  db.$transaction(async (tx) => {
    const [endpoint] = await tx.webhookEndpoint.updateManyAndReturn({ where: { id: endpointId, enabled: true }, data: { enabled: false, disabledReason: reason } });
    if (!endpoint) return false;
    await tx.webhookDelivery.updateMany({ where: { endpointId, status: "PENDING" }, data: { status: "FAILED", nextAttemptAt: null, lastError: "The webhook was turned off" } });
    await publish(tx, endpoint.organizationId, [
      {
        id: `webhook_${endpointId}_${endpoint.updatedAt.getTime()}`,
        notification: { type: "webhookDisabled", href: "/app/settings/webhooks", data: { name: new URL(endpoint.url).host }, managersOnly: true },
      },
    ]);
    return true;
  });

const deliver = async (db: Db, id: string, now: Date, summary: WebhookRunSummary): Promise<void> => {
  // The claim moves the due time forward; whoever changes the row sends it.
  const { count } = await db.webhookDelivery.updateMany({
    where: { id, status: "PENDING", nextAttemptAt: { lte: now } },
    data: { attempts: { increment: 1 }, nextAttemptAt: new Date(Math.max(now.getTime(), Date.now()) + LEASE_MS) },
  });
  if (count !== 1) return;
  summary.claimed += 1;
  const delivery = await db.webhookDelivery.findUnique({ where: { id }, include: { endpoint: true } });
  if (!delivery) return;

  const result = await send(delivery, now);
  const finishedAt = new Date();
  if (result.ok) {
    summary.succeeded += 1;
    await db.webhookDelivery.updateMany({ where: { id }, data: { status: "SUCCEEDED", nextAttemptAt: null, lastStatus: result.status, lastError: null, deliveredAt: finishedAt } });
    await db.webhookEndpoint.updateMany({ where: { id: delivery.endpointId }, data: { lastSuccessAt: finishedAt } });
    return;
  }
  const exhausted = result.gone || delivery.attempts >= MAX_ATTEMPTS;
  const delay = RETRY_DELAYS_MS[Math.min(delivery.attempts, RETRY_DELAYS_MS.length) - 1];
  // Some jitter keeps the retries of one outage from arriving together.
  const wait = Math.max(delay * (1 + Math.random() * 0.1), result.retryAfterMs);
  await db.webhookDelivery.updateMany({
    where: { id },
    data: {
      status: exhausted ? "FAILED" : "PENDING",
      nextAttemptAt: exhausted ? null : new Date(now.getTime() + wait),
      lastStatus: result.status,
      lastError: result.error,
    },
  });
  summary[exhausted ? "failed" : "retried"] += 1;
  if (!exhausted) return;
  const { lastSuccessAt } = delivery.endpoint;
  const silentSince = delivery.createdAt;
  if (result.gone || !lastSuccessAt || lastSuccessAt < silentSince) {
    if (await disableEndpoint(db, delivery.endpointId, result.gone ? "gone" : "failing")) summary.disabled += 1;
  }
};

/** The oldest due delivery of every workspace, then the second oldest of each, and so on: a large import of one does not hold up the others. */
const dueDeliveries = (db: Db, now: Date, limit: number) =>
  db.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM (
      SELECT d."id", d."nextAttemptAt", row_number() OVER (PARTITION BY e."organizationId" ORDER BY d."nextAttemptAt", d."id") AS "turn"
      FROM "WebhookDelivery" d JOIN "WebhookEndpoint" e ON e."id" = d."endpointId"
      WHERE d."status" = 'PENDING' AND d."nextAttemptAt" <= ${now} AND e."enabled"
    ) due
    ORDER BY "turn", "nextAttemptAt", "id"
    LIMIT ${limit}`;

type RunOptions = {
  now?: Date;
  limit?: number;
  /** Keeps taking batches for this long; by default one batch. */
  budgetMs?: number;
};

/** Sends what is due. Overlapping runs share the work. */
export const dispatchWebhooks = async (db: Db, { now = new Date(), limit = DEFAULT_LIMIT, budgetMs = 0 }: RunOptions = {}): Promise<WebhookRunSummary> => {
  const summary: WebhookRunSummary = { claimed: 0, succeeded: 0, retried: 0, failed: 0, disabled: 0 };
  const stopAt = Date.now() + budgetMs;
  for (;;) {
    const due = await dueDeliveries(db, now, limit);
    for (let index = 0; index < due.length; index += CONCURRENCY) {
      await Promise.all(due.slice(index, index + CONCURRENCY).map(({ id }) => deliver(db, id, now, summary)));
      if (budgetMs > 0 && Date.now() >= stopAt) return summary;
    }
    // A sent or claimed delivery is not due any more, so a full batch means there may be more.
    if (due.length < limit || Date.now() >= stopAt) return summary;
  }
};
