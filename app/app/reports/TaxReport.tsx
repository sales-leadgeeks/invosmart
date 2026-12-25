import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { categoryName } from "@/lib/expenses/categories";
import { formatRate } from "@/lib/invoices/calculate";
import { formatMoney } from "@/lib/money";
import { taxReport } from "@/lib/reports/tax";

import { NothingInPeriod, ReportIntro, ReportPart, ReportParts, Figures, totalRowClass, type ReportContext } from "./parts";

export async function TaxReport(context: ReportContext) {
  const { db, scope, request, t, format } = context;
  const { output, input, totals } = await taxReport(db, scope, request.period);
  const amount = (value: number) => formatMoney(value, scope.currency);
  return (
    <>
      <ReportIntro>
        {t("reports.tax.description")} {t("reports.tax.notAReturn")}
      </ReportIntro>
      {output.length === 0 && input.length === 0 ? (
        <NothingInPeriod {...context} />
      ) : (
        <ReportParts>
          <Figures
            figures={[
              { label: t("reports.tax.outputTotal"), value: amount(totals.output) },
              { label: t("reports.tax.input"), value: amount(totals.input) },
              { label: t("reports.tax.difference"), value: amount(totals.difference) },
            ]}
          />
          <ReportPart title={t("reports.tax.output")} description={output.length > 0 ? t("reports.tax.outputDescription") : t("reports.tax.noOutput")}>
            {output.length > 0 ? (
              <Table label={t("reports.tax.output")}>
                <thead>
                  <tr>
                    <Th>{t("reports.tax.name")}</Th>
                    <Th numeric>{t("reports.tax.rate")}</Th>
                    <Th numeric>{t("reports.tax.base")}</Th>
                    <Th numeric>{t("reports.tax.amount")}</Th>
                    <Th numeric>{t("reports.tax.creditedBase")}</Th>
                    <Th numeric>{t("reports.tax.creditedTax")}</Th>
                    <Th numeric>{t("reports.tax.net")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {output.map((row) => (
                    <Tr key={`${row.rateBps}:${row.name}`}>
                      <Td className="font-medium">{row.name}</Td>
                      <Td numeric>{formatRate(row.rateBps)}</Td>
                      {[row.base, row.tax, row.creditedBase, row.creditedTax].map((value, index) => (
                        <Td key={index} numeric className="whitespace-nowrap">
                          {amount(value)}
                        </Td>
                      ))}
                      <Td numeric className="whitespace-nowrap font-medium">
                        {amount(row.tax - row.creditedTax)}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
                <tfoot>
                  <Tr className={totalRowClass}>
                    <Th scope="row" colSpan={6}>
                      {t("reports.total")}
                    </Th>
                    <Td numeric className="whitespace-nowrap">
                      {amount(totals.output)}
                    </Td>
                  </Tr>
                </tfoot>
              </Table>
            ) : null}
          </ReportPart>
          <ReportPart title={t("reports.tax.input")} description={input.length > 0 ? t("reports.tax.inputDescription") : t("reports.tax.noInput")}>
            {input.length > 0 ? (
              <Table label={t("reports.tax.input")}>
                <thead>
                  <tr>
                    <Th>{t("reports.category")}</Th>
                    <Th numeric className="max-sm:hidden">{t("reports.tax.expenses")}</Th>
                    <Th numeric>{t("reports.tax.expenseAmount")}</Th>
                    <Th numeric>{t("reports.tax.inputAmount")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {input.map((row) => (
                    <Tr key={categoryName(row.category, t)}>
                      <Td className="font-medium">
                        {categoryName(row.category, t)}
                        <span className="block text-xs font-normal text-muted sm:hidden">
                          {t("reports.tax.expenses")}: {format.number(row.expenses)}
                        </span>
                      </Td>
                      <Td numeric className="max-sm:hidden">
                        {format.number(row.expenses)}
                      </Td>
                      <Td numeric className="whitespace-nowrap">
                        {amount(row.amount)}
                      </Td>
                      <Td numeric className="whitespace-nowrap font-medium">
                        {amount(row.tax)}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
                <tfoot>
                  <Tr className={totalRowClass}>
                    <Th scope="row" colSpan={2}>
                      {t("reports.total")}
                    </Th>
                    <Td className="max-sm:hidden" />
                    <Td numeric className="whitespace-nowrap">
                      {amount(totals.input)}
                    </Td>
                  </Tr>
                </tfoot>
              </Table>
            ) : null}
          </ReportPart>
        </ReportParts>
      )}
    </>
  );
}
