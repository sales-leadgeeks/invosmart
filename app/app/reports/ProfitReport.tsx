import { ColumnChart } from "@/components/charts/ColumnChart";
import { Section } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { cn } from "@/lib/cn";
import { categoryName } from "@/lib/expenses/categories";
import { formatMoney } from "@/lib/money";
import { profitReport } from "@/lib/reports/profit";

import { NothingInPeriod, ReportIntro, ReportPart, ReportParts, ShareList, Figures, totalRowClass, type ReportContext } from "./parts";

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
        <ReportParts>
          <Figures
            figures={[
              { label: incomeLabel, value: amount(totals.income) },
              { label: t("reports.profit.expenses"), value: amount(totals.expenses) },
              { label: t("reports.profit.profit"), value: amount(totals.profit) },
            ]}
          />
          <Section>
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
            <div className="mt-6">
              <Table label={t("reports.names.profit")}>
                <thead>
                  <tr>
                    <Th>{t("reports.profit.month")}</Th>
                    {/* First, because a phone has no room for all three. */}
                    <Th numeric>{t("reports.profit.profit")}</Th>
                    <Th numeric>{incomeLabel}</Th>
                    <Th numeric>{t("reports.profit.expenses")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((row) => (
                    <Tr key={row.month}>
                      <Td className="whitespace-nowrap">{format.calendarMonth(row.month)}</Td>
                      <Td numeric className={cn("whitespace-nowrap font-bold", row.profit < 0 && "text-danger")}>
                        {amount(row.profit)}
                      </Td>
                      <Td numeric className="whitespace-nowrap">
                        {amount(row.income)}
                      </Td>
                      <Td numeric className="whitespace-nowrap">
                        {amount(row.expenses)}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
                <tfoot>
                  <Tr className={totalRowClass}>
                    <Th scope="row">{t("reports.total")}</Th>
                    {[totals.profit, totals.income, totals.expenses].map((value, index) => (
                      <Td key={index} numeric className="whitespace-nowrap">
                        {amount(value)}
                      </Td>
                    ))}
                  </Tr>
                </tfoot>
              </Table>
            </div>
          </Section>
          <ReportPart title={t("reports.profit.byCategory")} description={categories.length === 0 ? t("reports.profit.noExpenses") : undefined}>
            {categories.length > 0 ? (
              <ShareList
                rows={categories.map((row) => {
                  const name = categoryName(row.category, t);
                  return { key: name, label: name, amount: amount(row.amount), share: row.amount / totals.expenses };
                })}
              />
            ) : null}
          </ReportPart>
        </ReportParts>
      )}
    </>
  );
}
