import type { CalendarDate } from "@/lib/dates";
import { categoryName } from "@/lib/expenses/categories";
import type { MessageKey, Translate } from "@/lib/i18n/core";
import { dateCell, money, rate, type Cell, type Sheet } from "@/lib/spreadsheet/table";

import { AGING_BUCKETS, agingReport } from "./aging";
import { cashFlowReport } from "./cash-flow";
import { profitReport } from "./profit";
import type { ReportName, ReportRequest } from "./request";
import { revenueReport } from "./revenue";
import type { ReportScope } from "./sql";
import { taxReport } from "./tax";

type SheetContext = { db: Parameters<typeof taxReport>[0]; scope: ReportScope; today: CalendarDate; request: ReportRequest; t: Translate };

const column = (header: string, width?: number) => ({ header, width });

/** The numbers on screen as tables; amounts are in the currency of the report. */
const BUILDERS: Record<ReportName, (context: SheetContext) => Promise<Sheet[]>> = {
  aging: async ({ db, scope, today, t }) => {
    const { clients, totals } = await agingReport(db, scope, today);
    const amounts = (row: typeof totals): Cell[] => [...AGING_BUCKETS, "total" as const].map((key) => money(row[key], scope.currency));
    return [
      {
        name: t("reports.names.aging"),
        columns: [
          column(t("reports.client"), 32),
          ...AGING_BUCKETS.map((bucket) => column(t(`reports.aging.buckets.${bucket}`), 18)),
          column(t("reports.total"), 18),
          column(t("reports.currency"), 10),
        ],
        rows: [
          ...clients.map((row): Cell[] => [row.client, ...amounts(row), scope.currency]),
          [t("reports.total"), ...amounts(totals), scope.currency],
        ],
      },
    ];
  },

  revenue: async ({ db, scope, request, t }) => {
    const { clients, totals } = await revenueReport(db, scope, request.period);
    return [
      {
        name: t("reports.names.revenue"),
        columns: [
          column(t("reports.client"), 32),
          column(t("reports.revenue.invoices"), 10),
          column(t("reports.revenue.invoiced"), 18),
          column(t("reports.revenue.received"), 18),
          column(t("reports.revenue.daysToPay"), 20),
          column(t("reports.currency"), 10),
        ],
        rows: [
          ...clients.map((row): Cell[] => [
            row.client,
            row.invoices,
            money(row.invoiced, scope.currency),
            money(row.received, scope.currency),
            row.averageDaysToPay === null ? null : Number(row.averageDaysToPay.toFixed(1)),
            scope.currency,
          ]),
          [t("reports.total"), totals.invoices, money(totals.invoiced, scope.currency), money(totals.received, scope.currency), null, scope.currency],
        ],
      },
    ];
  },

  tax: async ({ db, scope, request, t }) => {
    const { output, input, totals } = await taxReport(db, scope, request.period);
    const amount = (value: number) => money(value, scope.currency);
    return [
      {
        name: t("reports.tax.output"),
        columns: [
          column(t("reports.tax.name"), 24),
          column(t("reports.tax.rate"), 10),
          column(t("reports.tax.base"), 18),
          column(t("reports.tax.amount"), 18),
          column(t("reports.tax.creditedBase"), 24),
          column(t("reports.tax.creditedTax"), 24),
          column(t("reports.tax.net"), 18),
          column(t("reports.currency"), 10),
        ],
        rows: [
          ...output.map((row): Cell[] => [
            row.name,
            rate(row.rateBps),
            amount(row.base),
            amount(row.tax),
            amount(row.creditedBase),
            amount(row.creditedTax),
            amount(row.tax - row.creditedTax),
            scope.currency,
          ]),
          [t("reports.total"), null, null, null, null, null, amount(totals.output), scope.currency],
        ],
      },
      {
        name: t("reports.tax.input"),
        columns: [column(t("reports.category"), 28), column(t("reports.tax.expenses"), 12), column(t("reports.tax.expenseAmount"), 18), column(t("reports.tax.inputAmount"), 18), column(t("reports.currency"), 10)],
        rows: [
          ...input.map((row): Cell[] => [categoryName(row.category, t), row.expenses, amount(row.amount), amount(row.tax), scope.currency]),
          [t("reports.total"), null, null, amount(totals.input), scope.currency],
        ],
      },
    ];
  },

  "cash-flow": async ({ db, scope, today, t }) => {
    const { overdue, weeks, later, withoutDueDate } = await cashFlowReport(db, scope, today);
    const row = (label: string, from: CalendarDate | null, to: CalendarDate | null, expected: typeof overdue): Cell[] => [
      label,
      dateCell(from),
      dateCell(to),
      expected.count,
      money(expected.amount, scope.currency),
      scope.currency,
    ];
    return [
      {
        name: t("reports.names.cash-flow"),
        columns: [
          column(t("reports.cashFlow.period"), 24),
          column(t("reports.cashFlow.from"), 14),
          column(t("reports.cashFlow.to"), 14),
          column(t("reports.cashFlow.invoices"), 10),
          column(t("reports.cashFlow.expected"), 18),
          column(t("reports.currency"), 10),
        ],
        rows: [
          row(t("reports.cashFlow.overdue"), null, null, overdue),
          ...weeks.map((week) => row(t("reports.cashFlow.week"), week.from, week.to, week)),
          row(t("reports.cashFlow.later"), null, null, later),
          row(t("reports.cashFlow.withoutDueDate"), null, null, withoutDueDate),
        ],
      },
    ];
  },

  profit: async ({ db, scope, request, t }) => {
    const { months, totals, categories } = await profitReport(db, scope, request.period, request.profit);
    const amount = (value: number) => money(value, scope.currency);
    const tax = t(request.profit.includeTax ? "reports.profit.taxIncluded" : "reports.profit.taxExcluded");
    const income = `${t(`reports.profit.bases.${request.profit.basis}`)} (${tax})`;
    return [
      {
        name: t("reports.names.profit"),
        columns: [
          column(t("reports.profit.month"), 14),
          column(income, 28),
          column(`${t("reports.profit.expenses")} (${tax})`, 28),
          column(t("reports.profit.profit"), 18),
          column(t("reports.currency"), 10),
        ],
        rows: [
          ...months.map((row): Cell[] => [row.month.slice(0, 7), amount(row.income), amount(row.expenses), amount(row.profit), scope.currency]),
          [t("reports.total"), amount(totals.income), amount(totals.expenses), amount(totals.profit), scope.currency],
        ],
      },
      {
        name: t("reports.profit.byCategory"),
        columns: [column(t("reports.category"), 28), column(`${t("reports.profit.expenses")} (${tax})`, 28), column(t("reports.currency"), 10)],
        rows: categories.map((row): Cell[] => [categoryName(row.category, t), amount(row.amount), scope.currency]),
      },
    ];
  },
};

export const reportSheets = (context: SheetContext): Promise<Sheet[]> => BUILDERS[context.request.report](context);

export const reportTitle = (report: ReportName, t: Translate): string => t(`reports.names.${report}` as MessageKey);
