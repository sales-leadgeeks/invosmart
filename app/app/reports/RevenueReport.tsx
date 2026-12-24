import Link from "next/link";

import { ShareBar } from "@/components/charts/ShareBar";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { formatMoney } from "@/lib/money";
import { revenueReport } from "@/lib/reports/revenue";

import { NothingInPeriod, ReportIntro, Tiles, totalRowClass, type ReportContext } from "./parts";

const MAX_ROWS = 50;

export async function RevenueReport(context: ReportContext) {
  const { db, scope, request, t, format } = context;
  const { clients, totals } = await revenueReport(db, scope, request.period);
  const amount = (value: number) => formatMoney(value, scope.currency);
  const days = (value: number | null) => (value === null ? "–" : format.number(Math.round(value)));
  return (
    <>
      <ReportIntro>{t("reports.revenue.description")}</ReportIntro>
      {clients.length === 0 ? (
        <NothingInPeriod {...context} />
      ) : (
        <>
          <Tiles
            tiles={[
              { label: t("reports.revenue.received"), value: amount(totals.received) },
              { label: t("reports.revenue.invoiced"), value: amount(totals.invoiced) },
              { label: t("reports.revenue.invoices"), value: format.number(totals.invoices) },
            ]}
          />
          <Table label={t("reports.names.revenue")} className="border-t border-line">
            <thead>
              <tr>
                <Th>{t("reports.client")}</Th>
                <Th className="max-md:hidden">{t("reports.share")}</Th>
                <Th numeric>{t("reports.revenue.received")}</Th>
                <Th numeric>{t("reports.revenue.invoiced")}</Th>
                <Th numeric>{t("reports.revenue.invoices")}</Th>
                <Th numeric>{t("reports.revenue.daysToPay")}</Th>
              </tr>
            </thead>
            <tbody>
              {clients.slice(0, MAX_ROWS).map((row) => {
                const share = totals.received > 0 ? row.received / totals.received : 0;
                return (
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
                    <Td className="w-48 max-md:hidden">
                      <span className="flex items-center gap-2">
                        <ShareBar share={share} />
                        <span className="w-10 shrink-0 text-right text-xs tabular-nums text-muted">{format.percent(Math.round(share * 100) / 100)}</span>
                      </span>
                    </Td>
                    <Td numeric className="whitespace-nowrap font-medium">
                      {amount(row.received)}
                    </Td>
                    <Td numeric className="whitespace-nowrap">
                      {amount(row.invoiced)}
                    </Td>
                    <Td numeric>{format.number(row.invoices)}</Td>
                    <Td numeric>{days(row.averageDaysToPay)}</Td>
                  </Tr>
                );
              })}
            </tbody>
            <tfoot>
              <Tr className={totalRowClass}>
                <Th scope="row">{t("reports.total")}</Th>
                <Td className="max-md:hidden" />
                <Td numeric className="whitespace-nowrap">
                  {amount(totals.received)}
                </Td>
                <Td numeric className="whitespace-nowrap">
                  {amount(totals.invoiced)}
                </Td>
                <Td numeric>{format.number(totals.invoices)}</Td>
                <Td />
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
