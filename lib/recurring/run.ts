import { addDays, endOfDay, toCalendarDate, toInstant } from "@/lib/dates";
import type { Db, RecurringInvoiceRow } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { publish } from "@/lib/events/publish";
import { readDocumentContent } from "@/lib/invoices/documents";
import { sendInvoice } from "@/lib/invoices/send";
import { insertInvoice, recordInvoiceCreated, type InvoiceActor } from "@/lib/invoices/service";
import { logger } from "@/lib/logger";

import { occurrenceOn } from "./schedule";

/** Occurrences one schedule may catch up in one run, for example after downtime. */
const MAX_PER_SCHEDULE = 12;
const BATCH = 100;
/** Room to send the emails afterwards; the cron job has a minute. */
const BUDGET_MS = 20_000;

export type RecurringRunSummary = { created: number; ended: number; failed: number; sent: number; sendFailed: number };

const actorOf = ({ organizationId, userId }: Pick<RecurringInvoiceRow, "organizationId" | "userId">): InvoiceActor => ({
  organizationId,
  userId,
  source: "recurring",
});

const today = (timeZone: string, now: Date) => toCalendarDate(now, timeZone);

/**
 * Creates the next due invoice of one schedule and moves it on, in one
 * transaction. Returns null when nothing is due (any more): another run may
 * hold or have finished it.
 */
const createNext = (db: Db, scheduleId: string, now: Date) =>
  db.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "RecurringInvoice" WHERE "id" = ${scheduleId} AND "status" = 'ACTIVE' FOR UPDATE SKIP LOCKED`;
    if (!locked) return null;
    const schedule = await tx.recurringInvoice.findUniqueOrThrow({
      where: { id: scheduleId },
      include: { organization: { select: { timeZone: true } } },
    });
    const { timeZone } = schedule.organization;
    const occurrence = schedule.nextOn;
    if (!occurrence || occurrence > today(timeZone, now)) return null;

    const invoice = await insertInvoice(tx, actorOf(schedule), {
      ...readDocumentContent(schedule),
      client: schedule.client,
      clientId: schedule.clientId,
      notes: schedule.notes,
      issuedAt: toInstant(occurrence, timeZone),
      dueAt: schedule.dueInDays === null ? null : endOfDay(addDays(occurrence, schedule.dueInDays), timeZone).toISOString(),
    });
    await tx.invoice.update({ where: { id: invoice.id }, data: { recurringId: schedule.id, recurringOn: occurrence, sendPending: schedule.autoSend } });
    const nextOn = occurrenceOn(schedule, schedule.position + 1);
    await tx.recurringInvoice.update({
      where: { id: schedule.id },
      data: { position: schedule.position + 1, nextOn, status: nextOn ? "ACTIVE" : "ENDED", lastError: null },
    });
    return { invoice, schedule, ended: nextOn === null };
  });

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);

/** Shown on the schedule, and once per occasion as a notification. */
const reportFailure = async (db: Db, scheduleId: string, problem: string, occasion: string) => {
  const [schedule] = await db.recurringInvoice.updateManyAndReturn({ where: { id: scheduleId }, data: { lastError: problem } });
  if (!schedule) return;
  await publish(db, schedule.organizationId, [
    {
      id: `recurring_${scheduleId}_${occasion}`,
      notification: { type: "recurringFailed", href: `/app/invoices/recurring/${scheduleId}`, data: { client: schedule.client } },
    },
  ]);
};

/** Emails invoices of auto-send schedules; a temporary failure is tried again by a later run. */
const sendPending = async (db: Db, summary: RecurringRunSummary) => {
  const pending = await db.invoice.findMany({
    where: { sendPending: true },
    orderBy: { createdAt: "asc" },
    take: BATCH,
    select: { id: true, organizationId: true, userId: true, status: true, recurringId: true },
  });
  for (const invoice of pending) {
    let done = true;
    let problem: string | null = null;
    // Someone may have sent, issued or voided it in the meantime.
    if (invoice.status === "DRAFT") {
      try {
        const result = await sendInvoice(db, { organizationId: invoice.organizationId, userId: invoice.userId, source: "recurring" }, invoice.id);
        if (result.ok) summary.sent += 1;
        else {
          done = !result.retryable || result.retryAt === null;
          problem = "The invoice could not be emailed";
        }
      } catch (error) {
        problem = errorText(error);
        // A missing configuration can be fixed; a bad address needs a person.
        done = error instanceof DomainError && error.code !== "EMAIL_NOT_CONFIGURED";
      }
    }
    if (problem) {
      summary.sendFailed += 1;
      if (invoice.recurringId) await reportFailure(db, invoice.recurringId, problem, `${invoice.id}`);
    }
    if (done) await db.invoice.updateMany({ where: { id: invoice.id }, data: { sendPending: false } });
  }
};

/** Creates everything one schedule owes. One broken schedule must not stop the others; its page shows why. */
const runSchedule = async (db: Db, id: string, now: Date, summary: RecurringRunSummary): Promise<void> => {
  try {
    for (let count = 0; count < MAX_PER_SCHEDULE; count += 1) {
      const result = await createNext(db, id, now);
      if (!result) break;
      summary.created += 1;
      recordInvoiceCreated(result.invoice, actorOf(result.schedule), { recurringId: id });
      if (result.ended) {
        summary.ended += 1;
        break;
      }
    }
  } catch (error) {
    summary.failed += 1;
    logger.error("Recurring schedule failed", { scheduleId: id, error });
    await reportFailure(db, id, errorText(error), toCalendarDate(now, "UTC"));
  }
};

/** Idempotent: overlapping runs share the work, and an occurrence is never invoiced twice. */
export const runRecurringInvoices = async (db: Db, now = new Date()): Promise<RecurringRunSummary> => {
  const summary: RecurringRunSummary = { created: 0, ended: 0, failed: 0, sent: 0, sendFailed: 0 };
  // The date line: no time zone is ahead of UTC+14.
  const latest = toCalendarDate(now, "Pacific/Kiritimati");
  const stopAt = Date.now() + BUDGET_MS;
  // By id: a schedule that keeps failing is passed, not tried again in this run.
  for (let after: string | undefined; ; ) {
    const due = await db.recurringInvoice.findMany({
      where: { status: "ACTIVE", nextOn: { lte: latest }, ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: "asc" },
      take: BATCH,
      select: { id: true },
    });
    for (const { id } of due) await runSchedule(db, id, now, summary);
    after = due.at(-1)?.id;
    if (due.length < BATCH || Date.now() >= stopAt) break;
  }
  await sendPending(db, summary);
  return summary;
};
