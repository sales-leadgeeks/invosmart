import type { Metadata } from "next";

import { LineChart } from "@/components/charts/LineChart";
import { AgentOffNotice } from "@/components/operator/notices";
import { ButtonLink } from "@/components/ui/Button";
import { Badge, EmptyState, Notice, PageHeader, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { loadOperatorPage } from "@/lib/devtools/operator-page";
import { checkPeers, federationState, readFederationConfig } from "@/lib/federation/bus";
import { listNetworkHistory, listReports } from "@/lib/federation/sync";
import { getI18n } from "@/lib/i18n/server";

import { ShareButton } from "./ShareButton";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("operator.federation.title") };
}

export default async function FederationPage() {
  const { t, format } = await loadOperatorPage();
  const config = readFederationConfig();
  const [peers, reports, history] = config
    ? await Promise.all([checkPeers(config), listReports(config.tenantId), listNetworkHistory()])
    : [[], [], await listNetworkHistory()];
  return (
    <>
      <PageHeader title={t("operator.federation.title")} description={t("operator.federation.description")} actions={config ? <ShareButton /> : null} />
      {federationState() === "disabled" ? <AgentOffNotice t={t} name="ENABLE_AI_FEDERATION" /> : null}
      {federationState() === "not_configured" ? (
        <Notice tone="warning" title={t("operator.federation.notConfigured")} className="mb-4">
          {t("operator.federation.notConfiguredHint")}
        </Notice>
      ) : null}
      {config ? (
        <div className="mb-5 grid items-start gap-x-12 gap-y-10 xl:grid-cols-2">
          <Section>
            <SectionHeader title={t("operator.federation.peers")} />
            {peers.length === 0 ? (
              <EmptyState title={t("operator.federation.noPeers")} description={t("operator.federation.noPeersHint")} action={<ButtonLink href="/app/admin" variant="secondary">{t("operator.nav.overview")}</ButtonLink>} />
            ) : (
              <Table label={t("operator.federation.peers")}>
                <thead>
                  <tr>
                    <Th>{t("operator.federation.peer")}</Th>
                    <Th>{t("common.status")}</Th>
                    <Th numeric>{t("operator.federation.latency")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {peers.map(({ endpoint, reachable, latencyMs }) => (
                    <Tr key={endpoint}>
                      <Td className="break-all font-mono text-xs">{endpoint}</Td>
                      <Td>
                        <Badge tone={reachable ? "success" : "danger"}>{t(reachable ? "operator.federation.reachable" : "operator.federation.unreachable")}</Badge>
                      </Td>
                      <Td numeric>{latencyMs === null ? "–" : t("operator.ms", { value: format.number(latencyMs) })}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Section>
          <Section>
            <SectionHeader title={t("operator.federation.reports")} />
            {reports.length === 0 ? (
              <EmptyState title={t("operator.federation.noReports")} description={t("operator.federation.noReportsHint")} action={<ButtonLink href="/app/admin" variant="secondary">{t("operator.nav.overview")}</ButtonLink>} />
            ) : (
              <Table label={t("operator.federation.reports")}>
                <thead>
                  <tr>
                    <Th>{t("operator.federation.deployment")}</Th>
                    <Th numeric>{t("operator.federation.score")}</Th>
                    <Th numeric className="max-sm:hidden">
                      {t("operator.federation.recommendations")}
                    </Th>
                    <Th>{t("operator.federation.reported")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map(({ tenantId, own, trustScore, recommendations, reportedAt }) => (
                    <Tr key={tenantId}>
                      <Td className="break-all">
                        {tenantId} {own ? <span className="text-muted">({t("operator.federation.own")})</span> : null}
                      </Td>
                      <Td numeric>{format.number(trustScore)}</Td>
                      <Td numeric className="max-sm:hidden">
                        {format.number(recommendations)}
                      </Td>
                      <Td className="whitespace-nowrap">{format.dateTime(reportedAt)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Section>
        </div>
      ) : null}
      {history.length > 0 ? (
        <Section>
          <SectionBody>
            <LineChart
              title={t("operator.federation.history")}
              unit="points"
              series={[t("operator.federation.score")]}
              points={history.map(({ createdAt, averageTrust }) => ({ at: createdAt.toISOString(), values: [averageTrust] }))}
            />
          </SectionBody>
        </Section>
      ) : null}
    </>
  );
}
