import { Prisma, type ExpenseCategory } from "@prisma/client";

import { toDateColumn } from "@/lib/dates";
import { fromBigInt, type DbTx } from "@/lib/db";

import type { DateRange } from "./period";
import { ISSUED, within, type ReportDb, type ReportScope } from "./sql";

type TaxAmounts = {
  /** Taxable amount and tax on the invoices of the period. */
  base: number;
  tax: number;
  /** The same on the credit notes of the period. */
  creditedBase: number;
  creditedTax: number;
};

export type OutputTaxRow = TaxAmounts & { name: string; rateBps: number };
export type InputTaxRow = { category: Pick<ExpenseCategory, "key" | "name">; expenses: number; amount: number; tax: number };

export type TaxReport = {
  output: OutputTaxRow[];
  input: InputTaxRow[];
  /** Output tax minus credit notes, input tax, and the difference. */
  totals: { output: number; input: number; difference: number };
};

/**
 * Tax by name and rate on an invoice-date basis: an invoice counts on its issue
 * date and a credit note on its own date, whether or not anything was paid.
 * An invoice that the previous release wrote has a tax amount but no lines; it
 * is read as one unnamed tax, like readTaxLines() does.
 */
const outputTax = async (db: ReportDb, { organizationId, currency, timeZone }: ReportScope, range: DateRange): Promise<OutputTaxRow[]> => {
  const mine = Prisma.sql`i."organizationId" = ${organizationId} AND i."currency" = ${currency} AND ${ISSUED}`;
  const line = (alias: string) => Prisma.raw(`${alias}->>'name' AS "name", (${alias}->>'rateBps')::int AS "rateBps"`);
  const rows = await db.$queryRaw<Array<{ name: string; rateBps: number; base: bigint; tax: bigint; creditedBase: bigint; creditedTax: bigint }>>`
    SELECT "name", "rateBps", sum("base")::bigint AS "base", sum("tax")::bigint AS "tax",
      sum("creditedBase")::bigint AS "creditedBase", sum("creditedTax")::bigint AS "creditedTax"
    FROM (
      SELECT ${line("t")}, (t->>'base')::bigint AS "base", (t->>'amount')::bigint AS "tax", 0 AS "creditedBase", 0 AS "creditedTax"
      FROM "Invoice" i CROSS JOIN LATERAL jsonb_array_elements(i."taxes") t
      WHERE ${mine} AND ${within(Prisma.sql`i."issuedAt"`, range, timeZone)}
      UNION ALL
      SELECT 'Tax', round(i."taxMinor" * 10000.0 / NULLIF(i."subtotalMinor", 0))::int, i."subtotalMinor", i."taxMinor", 0, 0
      FROM "Invoice" i
      WHERE ${mine} AND ${within(Prisma.sql`i."issuedAt"`, range, timeZone)} AND i."taxMinor" > 0 AND i."taxes" = '[]'::jsonb
      UNION ALL
      SELECT ${line("t")}, 0, 0, (t->>'base')::bigint, (t->>'amount')::bigint
      FROM "CreditNote" n JOIN "Invoice" i ON i."id" = n."invoiceId" CROSS JOIN LATERAL jsonb_array_elements(n."taxes") t
      WHERE ${mine} AND ${within(Prisma.sql`n."issuedAt"`, range, timeZone)}
    ) AS lines
    GROUP BY 1, 2
    ORDER BY 1, 2`;
  return rows.map(({ name, rateBps, base, tax, creditedBase, creditedTax }) => ({
    name,
    rateBps: rateBps ?? 0,
    base: fromBigInt(base),
    tax: fromBigInt(tax),
    creditedBase: fromBigInt(creditedBase),
    creditedTax: fromBigInt(creditedTax),
  }));
};

const inputTax = async (db: Pick<DbTx, "expense" | "expenseCategory">, { organizationId, currency }: ReportScope, { from, to }: DateRange): Promise<InputTaxRow[]> => {
  const groups = await db.expense.groupBy({
    by: ["categoryId"],
    where: { organizationId, currency, tax: { gt: 0 }, spentOn: { gte: toDateColumn(from), lte: toDateColumn(to) } },
    _sum: { amount: true, tax: true },
    _count: { _all: true },
  });
  const categories = await db.expenseCategory.findMany({
    where: { organizationId, id: { in: groups.map(({ categoryId }) => categoryId) } },
    select: { id: true, key: true, name: true },
  });
  return groups
    .map(({ categoryId, _sum, _count }) => ({
      category: categories.find(({ id }) => id === categoryId) ?? { key: "other", name: null },
      expenses: _count._all,
      amount: fromBigInt(_sum.amount ?? 0),
      tax: fromBigInt(_sum.tax ?? 0),
    }))
    .sort((left, right) => right.tax - left.tax);
};

export const taxReport = async (db: ReportDb & Pick<DbTx, "expense" | "expenseCategory">, scope: ReportScope, range: DateRange): Promise<TaxReport> => {
  const [output, input] = [await outputTax(db, scope, range), await inputTax(db, scope, range)];
  const outputTotal = output.reduce((sum, row) => sum + row.tax - row.creditedTax, 0);
  const inputTotal = input.reduce((sum, row) => sum + row.tax, 0);
  return { output, input, totals: { output: outputTotal, input: inputTotal, difference: outputTotal - inputTotal } };
};
