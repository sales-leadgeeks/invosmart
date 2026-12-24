import { Download } from "lucide-react";
import type { Metadata } from "next";

import { StatusTabs } from "@/components/lists/StatusTabs";
import { ReportFilters } from "@/components/reports/ReportFilters";
import { ButtonLink } from "@/components/ui/Button";
import { Card, PageHeader } from "@/components/ui/Card";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import { firstParam, listHref, type SearchParams } from "@/lib/lists";
import { getReportCurrencies, hasPeriod, parseReportName, parseReportRequest, REPORTS, type ReportName } from "@/lib/reports/request";

import { AgingReport } from "./AgingReport";
import { CashFlowReport } from "./CashFlowReport";
import type { ReportContext } from "./parts";
import { ProfitReport } from "./ProfitReport";
import { RevenueReport } from "./RevenueReport";
import { TaxReport } from "./TaxReport";

const BASE_PATH = "/app/reports";

const VIEWS: Record<ReportName, (context: ReportContext) => Promise<React.ReactElement>> = {
  aging: AgingReport,
  revenue: RevenueReport,
  tax: TaxReport,
  "cash-flow": CashFlowReport,
  profit: ProfitReport,
};

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("reports.title") };
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format, settings, organizationId }, params] = await Promise.all([loadAppPage(), searchParams]);
  const report = parseReportName(firstParam(params.report)) ?? "aging";
  const today = toCalendarDate(new Date(), settings.timeZone);
  const currencies = await getReportCurrencies(db, organizationId, settings.defaultCurrency);
  const request = parseReportRequest(report, params, { today, currencies });
  const View = VIEWS[report];
  const exportHref = (fileFormat: string) => listHref(`/api/reports/${report}/export`, params, { report: null, format: fileFormat });

  return (
    <>
      <PageHeader
        title={t("reports.title")}
        actions={(["xlsx", "csv"] as const).map((fileFormat) => (
          <ButtonLink key={fileFormat} variant="secondary" prefetch={false} href={exportHref(fileFormat)} icon={<Download className="size-4" aria-hidden />}>
            {t(fileFormat === "xlsx" ? "reports.exportXlsx" : "reports.exportCsv")}
          </ButtonLink>
        ))}
      />
      <Card>
        <StatusTabs
          label={t("reports.tabs")}
          tabs={REPORTS.map((name) => ({
            key: name,
            label: t(`reports.names.${name}`),
            href: listHref(BASE_PATH, params, { report: name }),
            current: name === report,
          }))}
        />
        <ReportFilters
          currencies={currencies}
          currency={request.currency}
          period={hasPeriod(report) ? request.period : undefined}
          profit={report === "profit" ? request.profit : undefined}
        />
        <View db={db} scope={{ organizationId, currency: request.currency, timeZone: settings.timeZone }} today={today} request={request} t={t} format={format} />
      </Card>
    </>
  );
}
