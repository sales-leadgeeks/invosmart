import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ColumnChart } from "@/components/charts/ColumnChart";
import { ReportFilters } from "@/components/reports/ReportFilters";
import { Card, CardBody, CardHeader, EmptyState, Notice, PageHeader } from "@/components/ui/Card";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { isAiConfigured } from "@/lib/ai/invoice-draft";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { pickCurrency } from "@/lib/invoices/currencies";
import { loadAppPage } from "@/lib/invoices/page-data";
import { firstParam, type SearchParams } from "@/lib/lists";
import { formatMoney } from "@/lib/money";
import { loadInsight } from "@/lib/reports/insight";
import { getReportCurrencies } from "@/lib/reports/request";

import { InsightSummary } from "./InsightSummary";

const TOP_CLIENTS = 6;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.aiInsights") };
}

export default async function InsightPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format, settings, organizationId }, params] = await Promise.all([loadAppPage(), searchParams]);
  const currencies = await getReportCurrencies(db, organizationId, settings.defaultCurrency);
  const currency = pickCurrency(currencies, firstParam(params.currency));
  const insight = await loadInsight(db, { organizationId, currency, timeZone: settings.timeZone });
  const amount = (value: number) => formatMoney(value, currency);
  const period = t("reports.period.range", { from: format.calendarDate(insight.range.from), to: format.calendarDate(insight.range.to) });
  const topClients = insight.clients.filter(({ received }) => received > 0).slice(0, TOP_CLIENTS);
  const nothing = insight.received === 0 && insight.outstanding === 0 && insight.expenses === 0;

  return (
    <>
      <PageHeader title={t("nav.aiInsights")} description={t("insight.description", { period })} />
      <div className="flex flex-col gap-5">
        {nothing ? null : isAiConfigured() ? <InsightSummary key={currency} currency={currency} /> : <Notice tone="warning">{t("errors.AI_NOT_CONFIGURED")}</Notice>}
        <Card>
          <ReportFilters currencies={currencies} currency={currency} />
          {nothing ? (
            <EmptyState title={t("reports.empty")} description={t("reports.emptyDescription", { currency })} />
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-b border-line px-4 py-4 sm:px-5 lg:grid-cols-4">
                {[
                  [t("insight.received"), insight.received],
                  [t("insight.expenses"), insight.expenses],
                  [t("insight.outstanding"), insight.outstanding],
                  [t("insight.overdue"), insight.overdue],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-sm text-muted">{label}</dt>
                    <dd className="mt-0.5 text-base font-semibold sm:text-xl">{amount(Number(value))}</dd>
                  </div>
                ))}
              </dl>
              <CardBody>
                <ColumnChart
                  title={t("insight.byMonth")}
                  series={[t("insight.received"), t("insight.expenses")]}
                  currency={currency}
                  groups={insight.months.map(({ month, received, expenses }) => ({
                    key: month,
                    label: format.shortMonth(month),
                    title: format.calendarMonth(month),
                    values: [received, expenses],
                  }))}
                />
              </CardBody>
              <Table label={t("insight.byMonth")} className="border-t border-line">
                <thead>
                  <tr>
                    <Th>{t("reports.profit.month")}</Th>
                    <Th numeric>{t("insight.received")}</Th>
                    <Th numeric>{t("insight.expenses")}</Th>
                    <Th numeric>{t("insight.paidInvoices")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {insight.months.map(({ month, received, expenses, paidInvoices }) => (
                    <Tr key={month}>
                      <Td className="whitespace-nowrap">{format.calendarMonth(month)}</Td>
                      <Td numeric className="whitespace-nowrap">
                        {amount(received)}
                      </Td>
                      <Td numeric className="whitespace-nowrap">
                        {amount(expenses)}
                      </Td>
                      <Td numeric>{format.number(paidInvoices)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </>
          )}
        </Card>
        {topClients.length > 0 ? (
          <Card>
            <CardHeader
              title={t("insight.topClients")}
              actions={
                <Link href="/app/reports?report=revenue" className="inline-flex items-center gap-1 text-sm text-primary-ink underline-offset-2 hover:underline">
                  {t("insight.allReports")}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              }
            />
            <ul className="divide-y divide-line">
              {topClients.map(({ clientId, client, received }) => (
                <li key={`${clientId}:${client}`} className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm sm:px-5">
                  <span className="min-w-0 truncate font-medium">{client}</span>
                  <span className="whitespace-nowrap tabular-nums">{amount(received)}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
