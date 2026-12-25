import { ColumnChart } from "@/components/charts/ColumnChart";
import { Section } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { formatMoney } from "@/lib/money";
import { cashFlowReport } from "@/lib/reports/cash-flow";

import { Figures, NothingToReport, ReportIntro, ReportParts, type ReportContext } from "./parts";

export async function CashFlowReport({ db, scope, today, t, format }: ReportContext) {
  const { overdue, weeks, later, withoutDueDate } = await cashFlowReport(db, scope, today);
  const amount = (value: number) => formatMoney(value, scope.currency);
  const range = (week: { from: string; to: string }) => t("reports.cashFlow.weekRange", { from: format.dayMonth(week.from), to: format.calendarDate(week.to) });
  const total = (parts: Array<{ amount: number }>) => parts.reduce((sum, part) => sum + part.amount, 0);
  return (
    <>
      <ReportIntro>{t("reports.cashFlow.description")}</ReportIntro>
      {total([overdue, ...weeks, later, withoutDueDate]) === 0 ? (
        <NothingToReport t={t} description={t("reports.emptyDescription", { currency: scope.currency })} />
      ) : (
        <ReportParts>
          <Figures
            figures={[
              { label: t("reports.cashFlow.nextWeeks"), value: amount(total(weeks)) },
              { label: t("reports.cashFlow.overdue"), value: amount(overdue.amount), note: overdue.amount > 0 ? t("reports.cashFlow.overdueHint") : undefined },
            ]}
          />
          <Section>
            <ColumnChart
              title={t("reports.cashFlow.chart")}
              series={[t("reports.cashFlow.expected")]}
              currency={scope.currency}
              groups={weeks.map((week) => ({ key: week.from, label: format.dayMonth(week.from), title: range(week), values: [week.amount] }))}
            />
            <div className="mt-6">
              <Table label={t("reports.cashFlow.chart")}>
                <thead>
                  <tr>
                    <Th>{t("reports.cashFlow.period")}</Th>
                    <Th numeric>{t("reports.cashFlow.invoices")}</Th>
                    <Th numeric>{t("reports.cashFlow.expected")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { key: "overdue", label: t("reports.cashFlow.overdue"), ...overdue },
                    ...weeks.map((week) => ({ key: week.from, label: range(week), ...week })),
                    { key: "later", label: t("reports.cashFlow.later"), ...later },
                    { key: "undated", label: t("reports.cashFlow.withoutDueDate"), ...withoutDueDate },
                  ].map((row) => (
                    <Tr key={row.key}>
                      <Td>{row.label}</Td>
                      <Td numeric>{format.number(row.count)}</Td>
                      <Td numeric className="whitespace-nowrap font-medium">
                        {amount(row.amount)}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </Section>
        </ReportParts>
      )}
    </>
  );
}
