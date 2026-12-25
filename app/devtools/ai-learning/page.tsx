import type { Metadata } from "next";
import Link from "next/link";

import { AgentOffNotice, NeedsPosthogNotice } from "@/components/operator/notices";
import { impactText } from "@/components/operator/text";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, PageHeader, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { isAgentEnabled } from "@/lib/ai/flags";
import { listRouteResults } from "@/lib/ai/learning";
import { listEvents } from "@/lib/ai/orchestrator";
import { loadOperatorPage } from "@/lib/devtools/operator-page";
import { getI18n } from "@/lib/i18n/server";
import { isPerformanceDataConfigured } from "@/lib/monitoring/posthog-query";

import { MeasureButton } from "./MeasureButton";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("operator.results.title") };
}

export default async function ResultsPage() {
  const { t, format } = await loadOperatorPage();
  const [results, [insight]] = await Promise.all([listRouteResults(), listEvents({ types: ["insight_report"], limit: 1 })]);
  const enabled = isAgentEnabled("learning");
  const posthog = isPerformanceDataConfigured();
  return (
    <>
      <PageHeader title={t("operator.results.title")} description={t("operator.results.description")} actions={enabled && posthog ? <MeasureButton /> : null} />
      {enabled ? null : <AgentOffNotice t={t} name="ENABLE_AI_LEARNING" />}
      {enabled && !posthog ? <NeedsPosthogNotice t={t} /> : null}
      <div className="flex flex-col gap-10">
        {insight?.type === "insight_report" ? (
          <Section>
            <SectionHeader title={t("operator.results.insight")} description={format.dateTime(insight.createdAt)} />
            <SectionBody className="max-w-prose whitespace-pre-line text-sm">{insight.payload.text}</SectionBody>
          </Section>
        ) : null}
        <Section>
          {results.length === 0 ? (
            <EmptyState title={t("operator.results.empty")} description={t("operator.results.emptyHint")} action={<ButtonLink href="/devtools/ai-tuning" variant="secondary">{t("operator.nav.recommendations")}</ButtonLink>} />
          ) : (
            <Table label={t("operator.results.title")}>
              <thead>
                <tr>
                  <Th>{t("operator.results.route")}</Th>
                  <Th numeric>{t("operator.results.average")}</Th>
                  <Th numeric>{t("operator.results.changes")}</Th>
                  <Th numeric className="max-sm:hidden">
                    {t("operator.results.improved")}
                  </Th>
                  <Th numeric className="max-sm:hidden">
                    {t("operator.results.withdrawn")}
                  </Th>
                  <Th className="max-md:hidden">{t("operator.results.last")}</Th>
                </tr>
              </thead>
              <tbody>
                {results.map(({ route, averageImpact, measured, improved, withdrawn, lastMeasuredAt }) => (
                  <Tr key={route}>
                    <Td className="break-all">
                      <Link href={`/devtools/ai-tuning?q=${encodeURIComponent(route)}`} className="font-mono text-xs ink-link">
                        {route}
                      </Link>
                    </Td>
                    <Td numeric className="whitespace-nowrap">
                      {impactText(averageImpact, { t, format })}
                    </Td>
                    <Td numeric>{format.number(measured)}</Td>
                    <Td numeric className="max-sm:hidden">
                      {format.number(improved)}
                    </Td>
                    <Td numeric className="max-sm:hidden">
                      {format.number(withdrawn)}
                    </Td>
                    <Td className="whitespace-nowrap max-md:hidden">{format.dateTime(lastMeasuredAt)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>
      </div>
    </>
  );
}
