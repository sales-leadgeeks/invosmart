import { Prisma, type ExpenseCategory } from "@prisma/client";

import { toCalendarDate, type CalendarDate } from "@/lib/dates";
import { fromBigInt } from "@/lib/db";

import { monthsOf, type DateRange } from "./period";
import { bucketByDay, ISSUED, within, type ReportDb, type ReportScope } from "./sql";

/** Income counts when money arrives, or when the invoice is issued. Expenses always count on their date. */
export const PROFIT_BASES = ["received", "invoiced"] as const;
export type ProfitBasis = (typeof PROFIT_BASES)[number];

export type ProfitOptions = { basis: ProfitBasis; includeTax: boolean };

type Totals = { income: number; expenses: number; profit: number };
export type ProfitReport = {
  months: Array<Totals & { month: CalendarDate }>;
  totals: Totals;
  categories: Array<{ category: Pick<ExpenseCategory, "key" | "name">; amount: number }>;
};

type BucketRow = { position: number; amount: bigint; tax: bigint };

/** The part of a payment that is tax: the invoice's tax in proportion. */
const received = (db: ReportDb, { organizationId, currency, timeZone }: ReportScope, range: DateRange, months: CalendarDate[]) =>
  db.$queryRaw<BucketRow[]>`
    SELECT ${bucketByDay(Prisma.sql`p."paidAt"`, months, timeZone)} AS "position",
      sum(p."paidAmountMinor" - p."refundedAmountMinor")::bigint AS "amount",
      sum(round((p."paidAmountMinor" - p."refundedAmountMinor")::numeric * i."taxMinor" / GREATEST(i."totalMinor", 1)))::bigint AS "tax"
    FROM "Payment" p JOIN "Invoice" i ON i."id" = p."invoiceId"
    WHERE i."organizationId" = ${organizationId} AND i."currency" = ${currency} AND ${ISSUED}
      AND ${within(Prisma.sql`p."paidAt"`, range, timeZone)}
    GROUP BY 1`;

const invoiced = (db: ReportDb, { organizationId, currency, timeZone }: ReportScope, range: DateRange, months: CalendarDate[]) => {
  const mine = Prisma.sql`i."organizationId" = ${organizationId} AND i."currency" = ${currency} AND ${ISSUED}`;
  return db.$queryRaw<BucketRow[]>`
    SELECT "position", sum("amount")::bigint AS "amount", sum("tax")::bigint AS "tax"
    FROM (
      SELECT ${bucketByDay(Prisma.sql`i."issuedAt"`, months, timeZone)} AS "position", i."totalMinor" AS "amount", i."taxMinor" AS "tax"
      FROM "Invoice" i
      WHERE ${mine} AND ${within(Prisma.sql`i."issuedAt"`, range, timeZone)}
      UNION ALL
      SELECT ${bucketByDay(Prisma.sql`n."issuedAt"`, months, timeZone)}, -n."amountMinor", -n."taxMinor"
      FROM "CreditNote" n JOIN "Invoice" i ON i."id" = n."invoiceId"
      WHERE ${mine} AND ${within(Prisma.sql`n."issuedAt"`, range, timeZone)}
    ) AS documents
    GROUP BY 1`;
};

const spent = (db: ReportDb, { organizationId, currency }: ReportScope, { from, to }: DateRange, months: CalendarDate[]) =>
  db.$queryRaw<Array<BucketRow & { key: string | null; name: string | null }>>`
    SELECT width_bucket(e."spentOn", ${months}::text[]::date[]) AS "position", k."key", k."name",
      sum(e."amountMinor")::bigint AS "amount", sum(e."taxMinor")::bigint AS "tax"
    FROM "Expense" e JOIN "ExpenseCategory" k ON k."id" = e."categoryId"
    WHERE e."organizationId" = ${organizationId} AND e."currency" = ${currency}
      AND e."spentOn" BETWEEN ${from}::date AND ${to}::date
    GROUP BY 1, 2, 3`;

export const profitReport = async (
  db: ReportDb,
  scope: ReportScope,
  range: DateRange,
  { basis, includeTax }: ProfitOptions,
  now = new Date(),
): Promise<ProfitReport> => {
  const starts = monthsOf(range);
  const income = await (basis === "received" ? received : invoiced)(db, scope, range, starts);
  const expenses = await spent(db, scope, range, starts);
  const value = ({ amount, tax }: Pick<BucketRow, "amount" | "tax">) => fromBigInt(amount) - (includeTax ? 0 : fromBigInt(tax));

  const months = starts.map((month) => ({ month, income: 0, expenses: 0, profit: 0 }));
  const categories = new Map<string, ProfitReport["categories"][number]>();
  for (const row of income) months[row.position - 1].income += value(row);
  for (const { key, name, ...row } of expenses) {
    months[row.position - 1].expenses += value(row);
    const id = key ?? `name:${name}`;
    categories.set(id, { category: { key, name }, amount: (categories.get(id)?.amount ?? 0) + value(row) });
  }
  for (const month of months) month.profit = month.income - month.expenses;

  // The rest of a year that is still running says nothing yet.
  const today = toCalendarDate(now, scope.timeZone);
  while (months.length > 1 && months.at(-1)!.month > today && months.at(-1)!.income === 0 && months.at(-1)!.expenses === 0) months.pop();

  const sum = (key: keyof Totals) => months.reduce((total, month) => total + month[key], 0);
  return {
    months,
    totals: { income: sum("income"), expenses: sum("expenses"), profit: sum("profit") },
    categories: [...categories.values()].sort((left, right) => right.amount - left.amount),
  };
};
