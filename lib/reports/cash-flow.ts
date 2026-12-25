import { Prisma } from "@prisma/client";

import { addDays, daysBetween, type CalendarDate } from "@/lib/dates";
import { fromBigInt } from "@/lib/db";

import { upcoming } from "@/lib/recurring/schedule";

import { bucketByDay, OPEN, type ReportDb, type ReportScope } from "./sql";

const FORECAST_WEEKS = 12;

export type Expected = { amount: number; count: number };

export type CashFlowReport = {
  /** Past due: when this money arrives is not known. */
  overdue: Expected;
  /** From today, Monday to Sunday; the first week can be shorter. */
  weeks: Array<Expected & { from: CalendarDate; to: CalendarDate }>;
  later: Expected;
  withoutDueDate: Expected;
};

/**
 * One kind of expected receipts, added up by position: null without a date, 0
 * before today, 1 to FORECAST_WEEKS for the weeks, and one more for later.
 */
type ForecastSource = (db: ReportDb, scope: ReportScope, weekStarts: CalendarDate[]) => Promise<Array<{ position: number | null } & Expected>>;

const openInvoices: ForecastSource = async (db, { organizationId, currency, timeZone }, weekStarts) => {
  const rows = await db.$queryRaw<Array<{ position: number | null; amount: bigint; count: number }>>`
    SELECT ${bucketByDay(Prisma.sql`i."dueAt"`, weekStarts, timeZone)} AS "position",
      sum(i."totalMinor" - i."paidMinor" - i."creditedMinor")::bigint AS "amount", count(*)::int AS "count"
    FROM "Invoice" i
    WHERE i."organizationId" = ${organizationId} AND i."currency" = ${currency} AND ${OPEN}
      AND i."totalMinor" - i."paidMinor" - i."creditedMinor" > 0
    GROUP BY 1`;
  return rows.map((row) => ({ ...row, amount: fromBigInt(row.amount) }));
};

/** Invoices that active schedules will still create, on the day they will be due. */
const scheduledInvoices: ForecastSource = async (db, { organizationId, currency }, weekStarts) => {
  const schedules = await db.recurringInvoice.findMany({ where: { organizationId, currency, status: "ACTIVE", total: { gt: 0 } } });
  const end = weekStarts[weekStarts.length - 1];
  return schedules.flatMap((schedule) =>
    // Weekly is the shortest interval, so this many always reach past the forecast.
    upcoming(schedule, schedule.position, FORECAST_WEEKS + 1)
      .map((date) => addDays(date, schedule.dueInDays ?? 0))
      // A schedule has no last week, so what comes later is not counted.
      .filter((due) => due < end)
      .map((due) => ({ position: weekStarts.filter((start) => start <= due).length, amount: schedule.total, count: 1 })),
  );
};

const SOURCES: ForecastSource[] = [openInvoices, scheduledInvoices];

/** Monday of the week after `date`. */
const nextMonday = (date: CalendarDate): CalendarDate => addDays(date, 7 - (((daysBetween("1970-01-05", date) % 7) + 7) % 7));

/** Money expected from today on, by the due date of what is owed. */
export const cashFlowReport = async (db: ReportDb, scope: ReportScope, today: CalendarDate): Promise<CashFlowReport> => {
  const monday = nextMonday(today);
  const weekStarts = [today, ...Array.from({ length: FORECAST_WEEKS }, (_, index) => addDays(monday, index * 7))];
  const totals = new Map<number | null, Expected>();
  for (const source of SOURCES) {
    for (const { position, amount, count } of await source(db, scope, weekStarts)) {
      const total = totals.get(position) ?? { amount: 0, count: 0 };
      totals.set(position, { amount: total.amount + amount, count: total.count + count });
    }
  }
  const at = (position: number | null): Expected => totals.get(position) ?? { amount: 0, count: 0 };
  return {
    overdue: at(0),
    weeks: weekStarts.slice(0, FORECAST_WEEKS).map((from, index) => ({ from, to: addDays(weekStarts[index + 1], -1), ...at(index + 1) })),
    later: at(FORECAST_WEEKS + 1),
    withoutDueDate: at(null),
  };
};
