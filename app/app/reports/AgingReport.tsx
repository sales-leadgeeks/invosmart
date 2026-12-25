import Link from "next/link";

import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { formatMoney } from "@/lib/money";
import { AGING_BUCKETS, agingReport } from "@/lib/reports/aging";

import { Figures, NothingToReport, ReportIntro, ReportPart, ReportParts, ShareList, totalRowClass, type ReportContext } from "./parts";

const MAX_ROWS = 50;

export async function AgingReport({ db, scope, today, t, format }: ReportContext) {
  const { clients, totals } = await agingReport(db, scope, today);
  const amount = (value: number) => (value === 0 ? "–" : formatMoney(value, scope.currency));
  return (
    <>
      <ReportIntro>{t("reports.aging.description", { date: format.calendarDate(today) })}</ReportIntro>
      {clients.length === 0 ? (
        <NothingToReport t={t} description={t("reports.emptyDescription", { currency: scope.currency })} />
      ) : (
        <ReportParts>
          <Figures
            figures={[
              { label: t("reports.aging.outstanding"), value: formatMoney(totals.total, scope.currency) },
              { label: t("reports.aging.overdue"), value: formatMoney(totals.total - totals.current, scope.currency) },
            ]}
          />
          <ReportPart title={t("reports.aging.byAge")}>
            <ShareList
              rows={AGING_BUCKETS.map((bucket) => ({
                key: bucket,
                label: t(`reports.aging.buckets.${bucket}`),
                amount: formatMoney(totals[bucket], scope.currency),
                share: totals[bucket] / totals.total,
              }))}
            />
          </ReportPart>
          <ReportPart title={t("reports.aging.byClient")} description={t("reports.aging.noDueDate")}>
            <Table label={t("reports.aging.byClient")}>
              <thead>
                <tr>
                  <Th>{t("reports.client")}</Th>
                  {/* First, because the ages scroll out of sight on a phone. */}
                  <Th numeric>{t("reports.total")}</Th>
                  {AGING_BUCKETS.map((bucket) => (
                    <Th key={bucket} numeric>
                      {t(`reports.aging.buckets.${bucket}`)}
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {clients.slice(0, MAX_ROWS).map((row) => (
                  <Tr key={`${row.clientId}:${row.client}`}>
                    <Td className="min-w-36 font-medium">
                      {row.clientId ? (
                        <Link href={`/app/clients/${row.clientId}`} className="ink-link">
                          {row.client}
                        </Link>
                      ) : (
                        row.client
                      )}
                    </Td>
                    <Td numeric className="whitespace-nowrap font-bold">
                      {amount(row.total)}
                    </Td>
                    {AGING_BUCKETS.map((bucket) => (
                      <Td key={bucket} numeric className="whitespace-nowrap">
                        {amount(row[bucket])}
                      </Td>
                    ))}
                  </Tr>
                ))}
              </tbody>
              <tfoot>
                <Tr className={totalRowClass}>
                  <Th scope="row">{t("reports.total")}</Th>
                  {["total" as const, ...AGING_BUCKETS].map((key) => (
                    <Td key={key} numeric className="whitespace-nowrap">
                      {amount(totals[key])}
                    </Td>
                  ))}
                </Tr>
              </tfoot>
            </Table>
            {clients.length > MAX_ROWS ? (
              <p className="px-1 pt-4 text-sm text-muted">{t("reports.rowsLimited", { shown: MAX_ROWS, total: format.number(clients.length) })}</p>
            ) : null}
          </ReportPart>
        </ReportParts>
      )}
    </>
  );
}
