import Link from "next/link";

import { ShareBar } from "@/components/charts/ShareBar";
import { EmptyState } from "@/components/ui/Card";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { formatMoney } from "@/lib/money";
import { AGING_BUCKETS, agingReport } from "@/lib/reports/aging";

import { ReportIntro, SectionTitle, Tiles, totalRowClass, type ReportContext } from "./parts";

const MAX_ROWS = 50;

export async function AgingReport({ db, scope, today, t, format }: ReportContext) {
  const { clients, totals } = await agingReport(db, scope, today);
  const amount = (value: number) => (value === 0 ? "–" : formatMoney(value, scope.currency));
  return (
    <>
      <ReportIntro>{t("reports.aging.description", { date: format.calendarDate(today) })}</ReportIntro>
      {clients.length === 0 ? (
        <EmptyState title={t("reports.empty")} description={t("reports.emptyDescription", { currency: scope.currency })} />
      ) : (
        <>
          <Tiles
            tiles={[
              { label: t("reports.aging.outstanding"), value: formatMoney(totals.total, scope.currency) },
              { label: t("reports.aging.overdue"), value: formatMoney(totals.total - totals.current, scope.currency) },
            ]}
          />
          <SectionTitle title={t("reports.aging.byAge")} />
          <ul className="flex flex-col gap-3 px-4 pb-5 sm:px-5">
            {AGING_BUCKETS.map((bucket) => (
              <li key={bucket} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 text-sm sm:grid-cols-[11rem_minmax(0,1fr)_9rem]">
                <span>{t(`reports.aging.buckets.${bucket}`)}</span>
                <span className="text-right font-medium tabular-nums sm:order-last">{formatMoney(totals[bucket], scope.currency)}</span>
                <span className="col-span-2 sm:col-span-1">
                  <ShareBar share={totals[bucket] / totals.total} />
                </span>
              </li>
            ))}
          </ul>
          <SectionTitle title={t("reports.aging.byClient")} description={t("reports.aging.noDueDate")} />
          <Table label={t("reports.aging.byClient")}>
            <thead>
              <tr>
                <Th>{t("reports.client")}</Th>
                {AGING_BUCKETS.map((bucket) => (
                  <Th key={bucket} numeric>
                    {t(`reports.aging.buckets.${bucket}`)}
                  </Th>
                ))}
                <Th numeric>{t("reports.total")}</Th>
              </tr>
            </thead>
            <tbody>
              {clients.slice(0, MAX_ROWS).map((row) => (
                <Tr key={`${row.clientId}:${row.client}`}>
                  <Td className="min-w-36 font-medium">
                    {row.clientId ? (
                      <Link href={`/app/clients/${row.clientId}`} className="text-primary-ink underline-offset-2 hover:underline">
                        {row.client}
                      </Link>
                    ) : (
                      row.client
                    )}
                  </Td>
                  {AGING_BUCKETS.map((bucket) => (
                    <Td key={bucket} numeric className="whitespace-nowrap">
                      {amount(row[bucket])}
                    </Td>
                  ))}
                  <Td numeric className="whitespace-nowrap font-medium">
                    {amount(row.total)}
                  </Td>
                </Tr>
              ))}
            </tbody>
            <tfoot>
              <Tr className={totalRowClass}>
                <Th scope="row">{t("reports.total")}</Th>
                {[...AGING_BUCKETS, "total" as const].map((key) => (
                  <Td key={key} numeric className="whitespace-nowrap">
                    {amount(totals[key])}
                  </Td>
                ))}
              </Tr>
            </tfoot>
          </Table>
          {clients.length > MAX_ROWS ? (
            <p className="border-t border-line px-4 py-3 text-sm text-muted sm:px-5">{t("reports.rowsLimited", { shown: MAX_ROWS, total: format.number(clients.length) })}</p>
          ) : null}
        </>
      )}
    </>
  );
}
