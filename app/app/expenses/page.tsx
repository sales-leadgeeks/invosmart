import { Download, Plus, ScanLine, Tags, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ListToolbar } from "@/components/lists/ListToolbar";
import { Pagination } from "@/components/lists/Pagination";
import { SortableTh } from "@/components/lists/SortableTh";
import { ButtonLink } from "@/components/ui/Button";
import { Card, EmptyState, PageHeader } from "@/components/ui/Card";
import { MoneyTotals } from "@/components/ui/MoneyTotals";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { fromDateColumn } from "@/lib/dates";
import { db } from "@/lib/db";
import { categoryName, listCategories } from "@/lib/expenses/categories";
import { getExpenseCurrencies, listExpenses, parseExpenseListQuery } from "@/lib/expenses/list";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import { listHref, type SearchParams } from "@/lib/lists";
import { formatMoney } from "@/lib/money";

const BASE_PATH = "/app/expenses";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("expenses.title") };
}

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format, organizationId, settings, can }, params] = await Promise.all([loadAppPage(), searchParams]);
  const query = parseExpenseListQuery(params);
  const [{ expenses, totals, pagination }, categories, currencies] = await Promise.all([
    listExpenses(db, organizationId, query),
    listCategories(db, organizationId),
    getExpenseCurrencies(db, organizationId),
  ]);
  const empty = currencies.length === 0;
  const canWrite = can("write");
  const create = canWrite ? (
    <>
      <ButtonLink href="/app/receipts/scan" variant="secondary" icon={<ScanLine className="size-4" aria-hidden />}>
        {t("expenses.scan")}
      </ButtonLink>
      <ButtonLink href="/app/expenses/new" icon={<Plus className="size-4" aria-hidden />}>
        {t("expenses.new")}
      </ButtonLink>
    </>
  ) : null;
  const sortable = { query, basePath: BASE_PATH, params };

  return (
    <>
      <PageHeader
        title={t("expenses.title")}
        description={t("expenses.description")}
        actions={
          <>
            {canWrite ? (
              <ButtonLink href="/app/expenses/categories" variant="ghost" icon={<Tags className="size-4" aria-hidden />}>
                {t("expenses.manageCategories")}
              </ButtonLink>
            ) : null}
            {empty ? null : (
              <>
                <ButtonLink
                  variant="secondary"
                  prefetch={false}
                  href={listHref("/api/expenses/export", params, { page: null, pageSize: null, format: "xlsx" })}
                  icon={<Download className="size-4" aria-hidden />}
                >
                  {t("lists.export")}
                </ButtonLink>
                {create}
              </>
            )}
          </>
        }
      />
      <Card>
        {empty ? (
          <EmptyState icon={<Wallet aria-hidden />} title={t("expenses.empty")} description={t("expenses.emptyDescription")} action={create} />
        ) : (
          <>
            <ListToolbar
              searchLabel={t("expenses.search")}
              filters={[
                {
                  kind: "select",
                  name: "category",
                  label: t("expenses.category"),
                  options: categories
                    .filter(({ archivedAt, _count }) => !archivedAt || _count.expenses > 0)
                    .map((category) => ({ value: category.id, label: categoryName(category, t) })),
                },
                ...(currencies.length > 1
                  ? [{ kind: "select" as const, name: "currency", label: t("expenses.currency"), options: currencies.map((code) => ({ value: code, label: code })) }]
                  : []),
                { kind: "date", name: "from", label: t("expenses.from") },
                { kind: "date", name: "to", label: t("expenses.to") },
              ]}
            />
            {expenses.length === 0 ? (
              <EmptyState title={t("lists.noResults")} description={t("lists.noResultsDescription")} />
            ) : (
              <Table label={t("expenses.title")}>
                <thead>
                  <tr>
                    <SortableTh sort="date" className="max-sm:hidden" {...sortable}>
                      {t("expenses.date")}
                    </SortableTh>
                    <SortableTh sort="vendor" className="max-sm:pl-4" {...sortable}>
                      {t("expenses.vendor")}
                    </SortableTh>
                    <Th className="max-sm:hidden">{t("expenses.category")}</Th>
                    <Th className="max-lg:hidden">{t("expenses.client")}</Th>
                    <SortableTh sort="amount" numeric {...sortable}>
                      {t("expenses.amount")}
                    </SortableTh>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((expense) => {
                    const date = format.calendarDate(fromDateColumn(expense.spentOn));
                    const category = categoryName(expense.category, t);
                    return (
                      <Tr key={expense.id}>
                        <Td className="whitespace-nowrap text-muted max-sm:hidden">{date}</Td>
                        <Td className="max-sm:w-full max-sm:max-w-0 max-sm:pl-4 sm:max-w-80">
                          {canWrite ? (
                            <Link href={`/app/expenses/${expense.id}/edit`} className="font-medium text-primary-ink underline-offset-2 hover:underline">
                              {expense.vendor}
                            </Link>
                          ) : (
                            <span className="font-medium">{expense.vendor}</span>
                          )}
                          {expense.note ? <span className="block truncate text-xs text-muted">{expense.note}</span> : null}
                          <span className="block text-xs text-muted sm:hidden">
                            {date}, {category}
                          </span>
                        </Td>
                        <Td className="max-sm:hidden">{category}</Td>
                        <Td className="max-lg:hidden">
                          {expense.client ? (
                            <Link href={`/app/clients/${expense.client.id}`} className="underline-offset-2 hover:underline">
                              {expense.client.name}
                            </Link>
                          ) : (
                            "–"
                          )}
                        </Td>
                        <Td numeric className="whitespace-nowrap font-medium">
                          {formatMoney(expense.amount, expense.currency)}
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
            {expenses.length > 0 ? (
              <div className="flex items-start justify-between gap-4 border-t border-line px-4 py-3 text-sm font-semibold sm:px-5">
                <span>{t("expenses.total")}</span>
                <MoneyTotals totals={totals} emptyCurrency={settings.defaultCurrency} className="text-right" />
              </div>
            ) : null}
            <Pagination info={pagination} basePath={BASE_PATH} params={params} t={t} />
          </>
        )}
      </Card>
    </>
  );
}
