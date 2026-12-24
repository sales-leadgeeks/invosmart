import type { Db } from "@/lib/db";
import { addDays, toCalendarDate, toInstant } from "@/lib/dates";
import { createReminderOccurrenceKey } from "@/lib/team/reminders";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Local time of day at which reminders go out: people read them in working hours. */
export const REMINDER_HOUR = 9;
/** A missed run, for example during an outage, is made up for within this time. */
export const CATCH_UP_DAYS = 7;

/** 09:00 in the workspace's time zone, `offsetDays` after the due date. */
export const reminderTime = (dueAt: Date, offsetDays: number, timeZone: string): Date =>
  toInstant(addDays(toCalendarDate(dueAt, timeZone), offsetDays), timeZone, { hour: REMINDER_HOUR, minute: 0, second: 0 });

export type ScheduleSummary = { rules: number; created: number; superseded: number };

type Candidate = { organizationId: string; ruleId: string; invoiceId: string; dueAt: Date; offsetDays: number; scheduledAt: Date };

/**
 * Creates the occurrences that are due. Running it again creates nothing: the
 * occurrence key is unique. After a gap it catches up, but only on reminders
 * that would have been sent then, and an invoice gets only its latest one;
 * several at once would tell the client the same thing several times.
 */
export const scheduleReminders = async (db: Db, now = new Date()): Promise<ScheduleSummary> => {
  const rules = await db.invoiceReminderRule.findMany({
    where: { enabled: true },
    select: { id: true, organizationId: true, offsetDays: true, updatedAt: true, organization: { select: { timeZone: true } } },
  });
  const candidates: Candidate[] = [];
  for (const rule of rules) {
    // The due dates that can lead to a reminder now, with room for time zones.
    const earliest = now.getTime() - rule.offsetDays * DAY_MS - (CATCH_UP_DAYS + 2) * DAY_MS;
    const latest = now.getTime() - rule.offsetDays * DAY_MS + 2 * DAY_MS;
    const invoices = await db.invoice.findMany({
      where: {
        organizationId: rule.organizationId,
        status: { in: ["SENT", "UNPAID", "OVERDUE"] },
        dueAt: { gte: new Date(earliest), lte: new Date(latest) },
      },
      select: { id: true, dueAt: true, createdAt: true, events: { where: { type: "ISSUED" }, orderBy: { createdAt: "asc" }, take: 1, select: { createdAt: true } } },
    });
    for (const { id, dueAt, createdAt, events } of invoices) {
      if (!dueAt) continue;
      const scheduledAt = reminderTime(dueAt, rule.offsetDays, rule.organization.timeZone);
      const age = now.getTime() - scheduledAt.getTime();
      if (age < 0 || age > CATCH_UP_DAYS * DAY_MS) continue;
      const issuedAt = events[0]?.createdAt ?? createdAt;
      if (age > DAY_MS && (rule.updatedAt > scheduledAt || issuedAt > scheduledAt)) continue;
      candidates.push({ organizationId: rule.organizationId, ruleId: rule.id, invoiceId: id, dueAt, offsetDays: rule.offsetDays, scheduledAt });
    }
  }

  const latestFor = new Map<string, number>();
  for (const { invoiceId, scheduledAt } of candidates) latestFor.set(invoiceId, Math.max(latestFor.get(invoiceId) ?? 0, scheduledAt.getTime()));
  const isSuperseded = ({ invoiceId, scheduledAt }: Candidate) => scheduledAt.getTime() < latestFor.get(invoiceId)!;

  const created = await db.invoiceReminderOccurrence.createManyAndReturn({
    data: candidates.map((candidate) => ({
      organizationId: candidate.organizationId,
      invoiceId: candidate.invoiceId,
      ruleId: candidate.ruleId,
      occurrenceKey: createReminderOccurrenceKey(candidate),
      scheduledAt: candidate.scheduledAt,
      ...(isSuperseded(candidate) ? { status: "SKIPPED", error: "superseded" } : {}),
    })),
    skipDuplicates: true,
    select: { status: true },
  });
  const superseded = created.filter(({ status }) => status === "SKIPPED").length;
  return { rules: rules.length, created: created.length - superseded, superseded };
};
