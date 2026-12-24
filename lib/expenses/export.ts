import { fromDateColumn } from "@/lib/dates";
import type { DbTx } from "@/lib/db";
import type { MessageKey, Translate } from "@/lib/i18n/core";
import { readPages } from "@/lib/spreadsheet/pages";
import { dateCell, money, type Row, type Sheet } from "@/lib/spreadsheet/table";

import { categoryName } from "./categories";
import { expenseListInclude, expenseListWhere, expenseOrderBy, type ExpenseListQuery } from "./list";

/** The expenses of the list on screen: same filters, same order. */
export const expenseSheet = (tx: Pick<DbTx, "expense">, organizationId: string, query: ExpenseListQuery, t: Translate): Sheet => {
  const where = expenseListWhere(organizationId, query);
  const orderBy = expenseOrderBy(query);
  async function* rows(): AsyncGenerator<Row> {
    for await (const expense of readPages((page) => tx.expense.findMany({ where, orderBy, include: expenseListInclude, ...page }))) {
      yield [
        dateCell(fromDateColumn(expense.spentOn)),
        expense.vendor,
        categoryName(expense.category, t),
        expense.client?.name ?? null,
        money(expense.amount, expense.currency),
        money(expense.tax, expense.currency),
        expense.currency,
        expense.note,
        t(`expenses.sources.${expense.source}` as MessageKey),
      ];
    }
  }
  return {
    name: t("expenses.title"),
    columns: [
      { header: t("expenses.date"), width: 12 },
      { header: t("expenses.vendor"), width: 32 },
      { header: t("expenses.category"), width: 28 },
      { header: t("expenses.client"), width: 28 },
      { header: t("expenses.amount"), width: 18 },
      { header: t("expenses.tax") },
      { header: t("expenses.currency"), width: 10 },
      { header: t("expenses.note"), width: 40 },
      { header: t("expenses.source"), width: 18 },
    ],
    rows: rows(),
  };
};
