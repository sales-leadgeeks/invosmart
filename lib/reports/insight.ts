import { Prisma } from "@prisma/client";

import { addMonths, toCalendarDate, type CalendarDate } from "@/lib/dates";

import { agingReport } from "./aging";
import { monthsOf, type DateRange } from "./period";
import { profitReport } from "./profit";
import { revenueReport } from "./revenue";
import { bucketByDay, within, type ReportDb, type ReportScope } from "./sql";

const MONTHS = 6;

/** This month and the five before it, in the workspace's time zone. */
const lastMonths = (today: CalendarDate): DateRange => ({ from: addMonths(`${today.slice(0, 8)}01`, 1 - MONTHS), to: today });

/** Invoices per month: settled by payment month, still overdue by issue month. */
const invoiceCounts = (db: ReportDb, { organizationId, currency, timeZone }: ReportScope, range: DateRange, months: CalendarDate[]) =>
  db.$queryRaw<Array<{ position: number; paid: number; overdue: number }>>`
    SELECT "position", sum("paid")::int AS "paid", sum("overdue")::int AS "overdue"
    FROM (
      SELECT ${bucketByDay(Prisma.sql`i."paidAt"`, months, timeZone)} AS "position", 1 AS "paid", 0 AS "overdue"
      FROM "Invoice" i
      WHERE i."organizationId" = ${organizationId} AND i."currency" = ${currency} AND i."status" = 'PAID' AND ${within(Prisma.sql`i."paidAt"`, range, timeZone)}
      UNION ALL
      SELECT ${bucketByDay(Prisma.sql`i."issuedAt"`, months, timeZone)}, 0, 1
      FROM "Invoice" i
      WHERE i."organizationId" = ${organizationId} AND i."currency" = ${currency} AND i."status" = 'OVERDUE' AND ${within(Prisma.sql`i."issuedAt"`, range, timeZone)}
    ) AS counts
    GROUP BY 1`;

/** The last six months in one currency: what the AI summary and /api/insight/revenue are based on. */
export const loadInsight = async (db: ReportDb, scope: ReportScope, now = new Date()) => {
  const today = toCalendarDate(now, scope.timeZone);
  const range = lastMonths(today);
  const starts = monthsOf(range);
  const profit = await profitReport(db, scope, range, { basis: "received", includeTax: true }, now);
  const counts = await invoiceCounts(db, scope, range, starts);
  const revenue = await revenueReport(db, scope, range);
  const aging = await agingReport(db, scope, today);
  return {
    range,
    months: profit.months.map(({ month, income, expenses }, index) => {
      const count = counts.find(({ position }) => position === index + 1);
      return { month, received: income, expenses, paidInvoices: count?.paid ?? 0, overdueInvoices: count?.overdue ?? 0 };
    }),
    received: profit.totals.income,
    expenses: profit.totals.expenses,
    outstanding: aging.totals.total,
    overdue: aging.totals.total - aging.totals.current,
    clients: revenue.clients,
    overdueClients: aging.clients.filter(({ total, current }) => total > current).map(({ client }) => client),
  };
};

export type Insight = Awaited<ReturnType<typeof loadInsight>>;

/** The response of /api/insight/revenue. Amounts are money received, tax included, minus refunds. */
export const toRevenueInsight = ({ months, clients, overdueClients }: Insight, currency: string, currencies: string[]) => {
  const fastest = clients
    .flatMap(({ client, averageDaysToPay }) => (averageDaysToPay === null ? [] : [{ client, averageDays: Number(averageDaysToPay.toFixed(1)) }]))
    .sort((left, right) => left.averageDays - right.averageDays);
  const monthName = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
  return {
    /** Every amount below is in this currency; other currencies are not included. */
    currency,
    currencies,
    months: months.map(({ month }) => monthName.format(new Date(month))),
    revenue: months.map(({ received }) => received),
    paid: months.map(({ paidInvoices }) => paidInvoices),
    overdue: months.map(({ overdueInvoices }) => overdueInvoices),
    topClient: fastest[0] ?? null,
    overdueClients: [...overdueClients].sort(),
  };
};
