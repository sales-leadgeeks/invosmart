import type { Prisma } from "@prisma/client";

import { parseCalendarDate, toDateColumn } from "@/lib/dates";
import { fromBigInt, type DbTx } from "@/lib/db";
import { firstParam, pageInfo, pageWindow, parseListQuery, type ListQuery, type SearchParams } from "@/lib/lists";
import { sortCurrencyTotals, type MoneyTotal } from "@/lib/money";

const EXPENSE_SORTS = ["date", "vendor", "amount"] as const;

export type ExpenseListQuery = ListQuery<(typeof EXPENSE_SORTS)[number]> & {
  categoryId: string | null;
  currency: string | null;
  from: string | null;
  to: string | null;
};

const calendarDate = (value: string | undefined) => (value && parseCalendarDate(value) ? value : null);

export const parseExpenseListQuery = (params: SearchParams): ExpenseListQuery => {
  const currency = firstParam(params.currency)?.trim().toUpperCase();
  return {
    ...parseListQuery(params, EXPENSE_SORTS, { sort: "date", dir: "desc" }),
    categoryId: firstParam(params.category)?.trim() || null,
    currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null,
    from: calendarDate(firstParam(params.from)),
    to: calendarDate(firstParam(params.to)),
  };
};

export const expenseListWhere = (organizationId: string, query: ExpenseListQuery): Prisma.ExpenseWhereInput => ({
  organizationId,
  ...(query.categoryId ? { categoryId: query.categoryId } : {}),
  ...(query.currency ? { currency: query.currency } : {}),
  ...(query.from || query.to
    ? { spentOn: { ...(query.from ? { gte: toDateColumn(query.from) } : {}), ...(query.to ? { lte: toDateColumn(query.to) } : {}) } }
    : {}),
  ...(query.q
    ? {
        OR: [
          { vendor: { contains: query.q, mode: "insensitive" } },
          { note: { contains: query.q, mode: "insensitive" } },
          { client: { name: { contains: query.q, mode: "insensitive" } } },
        ],
      }
    : {}),
});

const SORT_FIELDS = { date: "spentOn", vendor: "vendor", amount: "amount" } as const;

export const expenseOrderBy = ({ sort, dir }: Pick<ExpenseListQuery, "sort" | "dir">): Prisma.ExpenseOrderByWithRelationInput[] => [
  { [SORT_FIELDS[sort]]: dir },
  { id: dir },
];

export const expenseListInclude = {
  category: { select: { key: true, name: true } },
  client: { select: { id: true, name: true } },
} as const satisfies Prisma.ExpenseInclude;

/** One page of expenses, with the total of everything that matches. */
export const listExpenses = async (db: Pick<DbTx, "expense">, organizationId: string, query: ExpenseListQuery) => {
  const where = expenseListWhere(organizationId, query);
  const [expenses, groups] = await Promise.all([
    db.expense.findMany({ where, orderBy: expenseOrderBy(query), include: expenseListInclude, ...pageWindow(query) }),
    db.expense.groupBy({ by: ["currency"], where, _sum: { amount: true }, _count: { _all: true } }),
  ]);
  const totals: MoneyTotal[] = sortCurrencyTotals(groups.map(({ currency, _sum }) => ({ currency, amount: fromBigInt(_sum.amount ?? 0) })));
  const count = groups.reduce((sum, { _count }) => sum + _count._all, 0);
  return { expenses, totals, pagination: pageInfo(query, count) };
};

/** Currencies the workspace has expenses in, most used first. */
export const getExpenseCurrencies = async (db: Pick<DbTx, "expense">, organizationId: string): Promise<string[]> => {
  const groups = await db.expense.groupBy({ by: ["currency"], where: { organizationId }, _count: { _all: true } });
  return groups.sort((a, b) => b._count._all - a._count._all || a.currency.localeCompare(b.currency)).map(({ currency }) => currency);
};
