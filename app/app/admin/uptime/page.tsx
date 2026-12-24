import { Activity } from "lucide-react";
import type { Metadata } from "next";

import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/Card";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { loadOperatorPage } from "@/lib/devtools/operator-page";
import type { Translate } from "@/lib/i18n/core";
import { getI18n } from "@/lib/i18n/server";
import { getUptime24h, getUptimeHistory } from "@/lib/monitoring/uptime";

import { CheckNow } from "./CheckNow";

const StateBadge = ({ status, t }: { status: string | undefined; t: Translate }) => {
  if (!status) return <Badge>{t("operator.uptime.unknown")}</Badge>;
  return status === "UP" ? <Badge tone="success">{t("operator.uptime.up")}</Badge> : <Badge tone="danger">{t("operator.uptime.down")}</Badge>;
};

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("operator.uptime.title") };
}

export default async function UptimePage() {
  const { t, format } = await loadOperatorPage();
  const [addresses, history] = await Promise.all([getUptime24h(), getUptimeHistory(50)]);
  const milliseconds = (value: number | null | undefined) => (value === null || value === undefined ? "–" : t("operator.ms", { value: format.number(Math.round(value)) }));
  return (
    <>
      <PageHeader title={t("operator.uptime.title")} description={t("operator.uptime.description")} actions={<CheckNow />} />
      <div className="flex flex-col gap-5">
        <Card>
          <CardHeader title={t("operator.uptime.last24h")} />
          <Table label={t("operator.uptime.last24h")}>
            <thead>
              <tr>
                <Th>{t("operator.uptime.address")}</Th>
                <Th>{t("operator.uptime.state")}</Th>
                <Th numeric>{t("operator.uptime.uptime")}</Th>
                <Th numeric className="max-sm:hidden">
                  {t("operator.uptime.average")}
                </Th>
                <Th numeric className="max-md:hidden">
                  {t("operator.uptime.checks")}
                </Th>
                <Th className="max-md:hidden">{t("operator.uptime.latest")}</Th>
              </tr>
            </thead>
            <tbody>
              {addresses.map(({ url, latest, uptime, averageLatencyMs, checks }) => (
                <Tr key={url}>
                  <Td className="break-all font-mono text-xs">{url}</Td>
                  <Td>
                    <StateBadge status={latest?.status} t={t} />
                  </Td>
                  <Td numeric>{uptime === null ? "–" : format.percent(uptime)}</Td>
                  <Td numeric className="max-sm:hidden">
                    {milliseconds(averageLatencyMs)}
                  </Td>
                  <Td numeric className="max-md:hidden">
                    {format.number(checks)}
                  </Td>
                  <Td className="whitespace-nowrap text-muted max-md:hidden">{format.dateTime(latest?.checkedAt)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title={t("operator.uptime.history")} />
          {history.length === 0 ? (
            <EmptyState icon={<Activity aria-hidden />} title={t("operator.uptime.empty")} description={t("operator.uptime.emptyHint")} />
          ) : (
            <Table label={t("operator.uptime.history")}>
              <thead>
                <tr>
                  <Th>{t("operator.moment")}</Th>
                  <Th>{t("operator.uptime.address")}</Th>
                  <Th>{t("operator.uptime.state")}</Th>
                  <Th numeric>{t("operator.uptime.code")}</Th>
                  <Th numeric>{t("operator.uptime.response")}</Th>
                  <Th>{t("operator.uptime.error")}</Th>
                </tr>
              </thead>
              <tbody>
                {history.map(({ id, createdAt, url, status, statusCode, latencyMs, error }) => (
                  <Tr key={id}>
                    <Td className="whitespace-nowrap text-muted">{format.dateTime(createdAt)}</Td>
                    <Td className="max-w-80 break-all font-mono text-xs">{url}</Td>
                    <Td>
                      <StateBadge status={status} t={t} />
                    </Td>
                    <Td numeric>{statusCode || "–"}</Td>
                    <Td numeric className="whitespace-nowrap">
                      {milliseconds(latencyMs)}
                    </Td>
                    <Td className="min-w-32 text-muted">{error ?? "–"}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
