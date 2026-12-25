import type { CalendarDate } from "@/lib/dates";
import type { DbTx } from "@/lib/db";
import { getExpenseCurrencies } from "@/lib/expenses/list";
import { getInvoiceCurrencies, pickCurrency } from "@/lib/invoices/currencies";
import { firstParam, type SearchParams } from "@/lib/lists";

import { parsePeriod, type Period, type PeriodPreset } from "./period";
import { PROFIT_BASES, type ProfitOptions } from "./profit";

export const REPORTS = ["aging", "revenue", "tax", "cash-flow", "profit"] as const;
export type ReportName = (typeof REPORTS)[number];

/** Reports about a period, and what they show first. The other two are about today. */
const DEFAULT_PERIODS: Partial<Record<ReportName, PeriodPreset>> = { revenue: "this-year", tax: "this-month", profit: "this-year" };

export const hasPeriod = (report: ReportName): boolean => report in DEFAULT_PERIODS;

export type ReportRequest = { report: ReportName; currency: string; period: Period; profit: ProfitOptions };

export const parseReportName = (value: string | undefined): ReportName | undefined => REPORTS.find((name) => name === value);

/** The query string that the page and its export share. */
export const parseReportRequest = (report: ReportName, params: SearchParams, context: { today: CalendarDate; currencies: string[] }): ReportRequest => ({
  report,
  currency: pickCurrency(context.currencies, firstParam(params.currency)),
  period: parsePeriod(params, context.today, DEFAULT_PERIODS[report] ?? "this-month"),
  profit: {
    basis: PROFIT_BASES.find((basis) => basis === firstParam(params.basis)) ?? "received",
    includeTax: firstParam(params.tax) === "included",
  },
});

/** Currencies with invoices or expenses: the workspace's own first, then the most used. */
export const getReportCurrencies = async (db: Pick<DbTx, "invoice" | "expense">, organizationId: string, defaultCurrency: string): Promise<string[]> => {
  const used = new Set([...(await getInvoiceCurrencies(db, { organizationId })), ...(await getExpenseCurrencies(db, organizationId))]);
  return used.has(defaultCurrency) || used.size === 0 ? [defaultCurrency, ...[...used].filter((code) => code !== defaultCurrency)] : [...used];
};
