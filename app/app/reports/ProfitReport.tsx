import { ColumnChart } from "@/components/charts/ColumnChart";
import { ShareBar } from "@/components/charts/ShareBar";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { cn } from "@/lib/cn";
import { categoryName } from "@/lib/expenses/categories";
import { formatMoney } from "@/lib/money";
import { profitReport } from "@/lib/reports/profit";

import { NothingInPeriod, ReportIntro, SectionTitle, Tiles, totalRowClass, type ReportContext } from "./parts";

export async function ProfitReport(context: ReportContext) {
  const { db, scope, request, t, format } = context;
  const { basis, includeTax } = request.profit;
  const { months, totals, categories } = await profitReport(db, scope, request.period, request.profit);
  const amount = (value: number) => formatMoney(value, scope.currency);
  const incomeLabel = t(`reports.profit.bases.${basis}`);
  const empty = months.every(({ income, expenses }) => income === 0 && expenses === 0);
  return (
    <>
      <ReportIntro>
        {t(`reports.profit.descriptions.${basis}`)} {t(includeTax ? "reports.profit.taxIncludedDescription" : "reports.profit.taxExcludedDescription")}
      </ReportIntro>
      {empty ? (
        <NothingInPeriod {...context} />
      ) : (
        <>
          <Tiles
            tiles={[
              { label: incomeLabel, value: amount(totals.income) },
              { label: t("reports.profit.expenses"), value: amount(totals.expenses) },
              { label: t("reports.profit.profit"), value: amount(totals.profit) },
            ]}
          />
          <div className="border-t border-line px-4 py-4 sm:px-5">
            <ColumnChart
              title={t("reports.profit.chart")}
              series={[incomeLabel, t("reports.profit.expenses")]}
              currency={scope.currency}
              groups={months.map((row) => ({
                key: row.month,
                label: months.length > 12 ? format.calendarMonth(row.month) : format.shortMonth(row.month),
                title: format.calendarMonth(row.month),
                values: [row.income, row.expenses],
              }))}
            />
          </div>
          <Table label={t("reports.names.profit")} className="border-t border-line">
            <thead>
              <tr>
                <Th>{t("reports.profit.month")}</Th>
                <Th numeric>{incomeLabel}</Th>
                <Th numeric>{t("reports.profit.expenses")}</Th>
                <Th numeric>{t("reports.profit.profit")}</Th>
              </tr>
            </thead>
            <tbody>
              {months.map((row) => (
                <Tr key={row.month}>
                  <Td className="whitespace-nowrap">{format.calendarMonth(row.month)}</Td>
                  <Td numeric className="whitespace-nowrap">
                    {amount(row.income)}
                  </Td>
                  <Td numeric className="whitespace-nowrap">
                    {amount(row.expenses)}
                  </Td>
                  <Td numeric className={cn("whitespace-nowrap font-medium", row.profit < 0 && "text-danger")}>
                    {amount(row.profit)}
                  </Td>
                </Tr>
              ))}
            </tbody>
            <tfoot>
              <Tr className={totalRowClass}>
                <Th scope="row">{t("reports.total")}</Th>
                {[totals.income, totals.expenses, totals.profit].map((value, index) => (
                  <Td key={index} numeric className="whitespace-nowrap">
                    {amount(value)}
                  </Td>
                ))}
              </Tr>
            </tfoot>
          </Table>
          <SectionTitle title={t("reports.profit.byCategory")} description={categories.length === 0 ? t("reports.profit.noExpenses") : undefined} />
          {categories.length > 0 ? (
            <ul className="flex flex-col gap-3 px-4 pb-5 sm:px-5">
              {categories.map((row) => {
                const name = categoryName(row.category, t);
                return (
                  <li key={name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 text-sm sm:grid-cols-[15rem_minmax(0,1fr)_9rem]">
                    <span className="truncate">{name}</span>
                    <span className="text-right font-medium tabular-nums sm:order-last">{amount(row.amount)}</span>
                    <span className="col-span-2 sm:col-span-1">
                      <ShareBar share={row.amount / totals.expenses} />
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </>
      )}
    </>
  );
}
