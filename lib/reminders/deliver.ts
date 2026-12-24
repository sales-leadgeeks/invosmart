import type { InvoiceReminderDelivery } from "@prisma/client";

import { logAuditEvent } from "@/lib/audit/auditLogger";
import type { Db, DbTx } from "@/lib/db";
import { publish } from "@/lib/events/publish";
import { recordInvoiceEvent } from "@/lib/invoices/events";
import { documentRelations } from "@/lib/invoices/issuer";
import type { InvoiceDocument } from "@/lib/invoices/pdf";
import { captureServerEvent } from "@/lib/server-telemetry";

import { readChannels, type ReminderChannel } from "./channels";
import { REMINDER_SENDERS, type ReminderSender, type SendResult } from "./senders";

const MINUTE = 60_000;
export const MAX_ATTEMPTS = 5;
/** Waits after the first to fourth failed attempt. */
export const RETRY_DELAYS_MS = [5 * MINUTE, 15 * MINUTE, 60 * MINUTE, 6 * 60 * MINUTE];
/** A worker that holds a delivery longer than this is taken for dead. */
export const LEASE_MS = 10 * MINUTE;

export type DeliverySummary = { scanned: number; sent: number; retried: number; failed: number; skipped: number };
export type DispatchOptions = {
  now?: Date;
  limit?: number;
  senders?: Partial<Record<ReminderChannel, ReminderSender>>;
  /** Keeps taking batches for this long; by default one batch. */
  budgetMs?: number;
};

/** Same delivery, same key; asking a member to send it again makes a new one. */
export const deliveryIdempotencyKey = (occurrenceKey: string, channel: string, redrives: number): string =>
  `reminder-delivery:v1:${occurrenceKey}:${channel}${redrives > 0 ? `:${redrives}` : ""}`;

/** PENDING while anything can still go out, then the worst that happened. */
export const reconcileOccurrence = async (tx: Pick<DbTx, "invoiceReminderDelivery" | "invoiceReminderOccurrence">, occurrenceId: string, now: Date): Promise<void> => {
  const statuses = (await tx.invoiceReminderDelivery.findMany({ where: { occurrenceId }, select: { status: true } })).map(({ status }) => status);
  const has = (...wanted: typeof statuses) => statuses.some((status) => wanted.includes(status));
  const status = has("PENDING", "PROCESSING") ? "PENDING" : has("RETRY") ? "RETRY" : has("FAILED") ? "FAILED" : has("SENT") ? "SENT" : "SKIPPED";
  await tx.invoiceReminderOccurrence.update({
    where: { id: occurrenceId },
    data: { status, ...(status === "SENT" ? { sentAt: now } : {}), ...(statuses.length === 0 ? { error: "no_channels" } : {}) },
  });
};

/** Takes a due delivery for this worker; only one of several concurrent claims succeeds. */
export const claimDelivery = async (db: Pick<Db, "invoiceReminderDelivery">, id: string, now: Date): Promise<InvoiceReminderDelivery | null> => {
  const [claimed] = await db.invoiceReminderDelivery.updateManyAndReturn({
    where: { id, status: { in: ["PENDING", "RETRY"] }, OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] },
    data: { status: "PROCESSING", attempts: { increment: 1 }, claimedAt: now, errorCode: null, errorMessage: null },
  });
  return claimed ?? null;
};

/** Gives back what a crashed worker held. The provider's idempotency key keeps the client from getting it twice. */
const recoverStaleClaims = async (db: Db, now: Date) => {
  const stale = { status: "PROCESSING" as const, claimedAt: { lt: new Date(now.getTime() - LEASE_MS) } };
  await db.invoiceReminderDelivery.updateMany({ where: { ...stale, attempts: { lt: MAX_ATTEMPTS } }, data: { status: "RETRY", nextAttemptAt: now, errorCode: "claim_timeout" } });
  await db.invoiceReminderDelivery.updateMany({ where: { ...stale, attempts: { gte: MAX_ATTEMPTS } }, data: { status: "FAILED", nextAttemptAt: null, errorCode: "claim_timeout" } });
};

type Occurrence = { id: string; organizationId: string; occurrenceKey: string; invoice: InvoiceDocument };

const report = (occurrence: Occurrence, delivery: InvoiceReminderDelivery, status: string, details: { providerRef?: string; errorCode?: string }) => {
  void captureServerEvent("invoice_reminder_delivery", {
    organizationId: occurrence.organizationId,
    deliveryId: delivery.id,
    channel: delivery.channel,
    status,
    attempts: delivery.attempts,
    errorCode: details.errorCode,
  });
  void logAuditEvent({
    tenantId: occurrence.organizationId,
    action: `INVOICE_REMINDER_${status}`,
    entity: "InvoiceReminderDelivery",
    entityId: delivery.id,
    details: { occurrenceId: occurrence.id, occurrenceKey: occurrence.occurrenceKey, channel: delivery.channel, attempts: delivery.attempts, status, ...details },
  });
};

/** Tells the team that a client was not reminded. */
export const publishFailedReminder = (tx: DbTx, { organizationId, invoice }: Pick<Occurrence, "organizationId"> & { invoice: { id: string; number: string; client: string } }, delivery: Pick<InvoiceReminderDelivery, "id" | "redrives">) =>
  publish(tx, organizationId, [
    {
      id: `reminder_${delivery.id}_${delivery.redrives}`,
      notification: { type: "reminderFailed", href: "/app/reminders?status=failed", data: { number: invoice.number, client: invoice.client } },
    },
  ]);

const finish = async (db: Db, occurrence: Occurrence, delivery: InvoiceReminderDelivery, result: SendResult, now: Date, summary: DeliverySummary) => {
  const delay = RETRY_DELAYS_MS[delivery.attempts - 1];
  const retry = !result.ok && !result.skipped && result.retryable && delivery.attempts < MAX_ATTEMPTS && delay !== undefined;
  const status = result.ok ? "SENT" : result.skipped ? "SKIPPED" : retry ? "RETRY" : "FAILED";
  await db.$transaction(async (tx) => {
    const { count } = await tx.invoiceReminderDelivery.updateMany({
      // Not ours any more if the lease ran out and another worker took over.
      where: { id: delivery.id, status: "PROCESSING", claimedAt: delivery.claimedAt },
      data: {
        status,
        nextAttemptAt: retry ? new Date(now.getTime() + delay) : null,
        ...(result.ok ? { sentAt: now, providerRef: result.providerRef, errorCode: null, errorMessage: null } : { errorCode: result.code, errorMessage: result.message.slice(0, 240) }),
      },
    });
    if (count === 0) return;
    if (result.ok) await recordInvoiceEvent(tx, occurrence.invoice, "REMINDED", { channel: delivery.channel });
    if (status === "FAILED") await publishFailedReminder(tx, occurrence, delivery);
  });
  summary[({ SENT: "sent", SKIPPED: "skipped", RETRY: "retried", FAILED: "failed" } as const)[status]] += 1;
  report(occurrence, delivery, status, result.ok ? { providerRef: result.providerRef } : { errorCode: result.code });
};

/** The oldest due reminder of every workspace, then the second oldest of each, and so on: all are due at nine in the morning. */
const dueOccurrences = (db: Db, now: Date, limit: number) =>
  db.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM (
      SELECT o."id", o."scheduledAt", row_number() OVER (PARTITION BY o."organizationId" ORDER BY o."scheduledAt", o."id") AS "turn"
      FROM "InvoiceReminderOccurrence" o
      WHERE o."scheduledAt" <= ${now} AND o."status" IN ('PENDING', 'RETRY')
        -- Those that only wait for a later retry must not fill the batch.
        AND (NOT EXISTS (SELECT 1 FROM "InvoiceReminderDelivery" d WHERE d."occurrenceId" = o."id")
          OR EXISTS (SELECT 1 FROM "InvoiceReminderDelivery" d WHERE d."occurrenceId" = o."id" AND d."status" IN ('PENDING', 'RETRY')
            AND (d."nextAttemptAt" IS NULL OR d."nextAttemptAt" <= ${now})))
    ) due
    ORDER BY "turn", "scheduledAt", "id"
    LIMIT ${limit}`;

const remind = async (db: Db, occurrence: Occurrence & { rule: { channels: unknown } }, now: Date, senders: NonNullable<DispatchOptions["senders"]>, summary: DeliverySummary): Promise<void> => {
  await db.invoiceReminderDelivery.createMany({
    data: readChannels(occurrence.rule.channels).map((channel) => ({ occurrenceId: occurrence.id, channel })),
    skipDuplicates: true,
  });
  const deliveries = await db.invoiceReminderDelivery.findMany({ where: { occurrenceId: occurrence.id, status: { in: ["PENDING", "RETRY"] } }, orderBy: { createdAt: "asc" } });
  for (const { id } of deliveries) {
    const delivery = await claimDelivery(db, id, now);
    if (!delivery) continue;
    // Read again right before sending: the client may have paid a second ago.
    const { status } = await db.invoice.findUniqueOrThrow({ where: { id: occurrence.invoice.id }, select: { status: true } });
    let result: SendResult;
    if (status === "PAID" || status === "VOID") {
      result = { ok: false, skipped: true, retryable: false, code: "paid_invoice", message: "The invoice is settled" };
    } else {
      try {
        const channel = delivery.channel as ReminderChannel;
        const send = senders[channel] ?? REMINDER_SENDERS[channel];
        result = await send({
          db,
          invoice: occurrence.invoice,
          organizationId: occurrence.organizationId,
          occurrenceKey: occurrence.occurrenceKey,
          idempotencyKey: deliveryIdempotencyKey(occurrence.occurrenceKey, channel, delivery.redrives),
          attempt: delivery.attempts,
        });
      } catch (error) {
        result = { ok: false, code: "unexpected_error", message: error instanceof Error ? error.message : String(error), retryable: true };
      }
    }
    await finish(db, occurrence, delivery, result, now, summary);
  }
  await reconcileOccurrence(db, occurrence.id, now);
};

/** Sends due reminders. Overlapping runs share the work, and each delivery goes out once. */
export const dispatchReminders = async (db: Db, { now = new Date(), limit = 50, senders = {}, budgetMs = 0 }: DispatchOptions = {}): Promise<DeliverySummary> => {
  const summary: DeliverySummary = { scanned: 0, sent: 0, retried: 0, failed: 0, skipped: 0 };
  await recoverStaleClaims(db, now);
  const stopAt = Date.now() + budgetMs;
  const batch = Math.min(Math.max(limit, 1), 250);
  for (;;) {
    const ids = (await dueOccurrences(db, now, batch)).map(({ id }) => id);
    const occurrences = await db.invoiceReminderOccurrence.findMany({
      where: { id: { in: ids } },
      include: { rule: { select: { channels: true } }, invoice: { include: documentRelations } },
    });
    summary.scanned += occurrences.length;
    occurrences.sort((left, right) => ids.indexOf(left.id) - ids.indexOf(right.id));
    for (const occurrence of occurrences) {
      await remind(db, occurrence, now, senders, summary);
      if (budgetMs > 0 && Date.now() >= stopAt) return summary;
    }
    if (ids.length < batch || Date.now() >= stopAt) return summary;
  }
};
