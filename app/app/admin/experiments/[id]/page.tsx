import { Trophy } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { probabilityText } from "@/components/operator/text";
import { Badge, Notice, PageHeader, Section } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { findExperiment, MIN_IMPRESSIONS, MIN_PROBABILITY } from "@/lib/ai/experiments";
import { isAgentEnabled } from "@/lib/ai/flags";
import { isAiConfigured } from "@/lib/ai/invoice-draft";
import { loadOperatorPage } from "@/lib/devtools/operator-page";
import { getFlag } from "@/lib/feature-flags";
import { getI18n } from "@/lib/i18n/server";

import { contentText, STATUS_TONES, variantName } from "../content";
import { AddVariant } from "./AddVariant";
import { VariantActions } from "./VariantActions";

type PageProps = { params: Promise<{ id: string }> };

const loadExperiment = async (params: PageProps["params"]) => {
  const { id } = await params;
  const experiment = /^[1-9]\d{0,8}$/.test(id) ? await findExperiment(Number(id)) : null;
  return experiment ?? notFound();
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  return { title: (await getI18n()).t("operator.experiments.name", { id: (await params).id }) };
}

export default async function ExperimentPage({ params }: PageProps) {
  const { t, format, userId } = await loadOperatorPage();
  const [experiment, showStats] = await Promise.all([loadExperiment(params), getFlag("bayesian_ab_overlay", { userId })]);
  const { id, contentId, axis, status, startAt, endAt, variants, winnerVariantId } = experiment;
  const open = status !== "completed";
  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {t("operator.experiments.name", { id })}
            <Badge tone={STATUS_TONES[status]}>{t(`operator.experiments.status.${status}`)}</Badge>
          </span>
        }
        description={`${t(`operator.experiments.axis.${axis}`)}. ${
          endAt
            ? t("operator.experiments.startedAndEnded", { content: contentId, start: format.date(startAt), end: format.date(endAt) })
            : t("operator.experiments.startedOn", { content: contentId, start: format.date(startAt) })
        }`}
        actions={open ? <AddVariant experimentId={id} axis={axis} canWriteWithAi={axis !== "SCHEDULE" && isAiConfigured()} /> : null}
      />
      <Section>
        <Table label={t("operator.experiments.variants")}>
          <thead>
            <tr>
              <Th>{t("operator.experiments.variant")}</Th>
              <Th numeric>{t("operator.experiments.views")}</Th>
              <Th numeric>{t("operator.experiments.clicks")}</Th>
              <Th numeric>{t("operator.experiments.conversions")}</Th>
              <Th numeric>{t("operator.experiments.rate")}</Th>
              {showStats ? (
                <>
                  <Th numeric>{t("operator.experiments.range")}</Th>
                  <Th numeric>{t("operator.experiments.best")}</Th>
                </>
              ) : null}
              <Th numeric>{t("operator.experiments.dwell")}</Th>
            </tr>
          </thead>
          <tbody>
            {variants.map(({ id: variantId, key, content, explanation, results, stats }) => (
              <Tr key={variantId}>
                <Td className="min-w-56 max-w-96 align-top">
                  <span className="flex flex-wrap items-center gap-2 font-medium">
                    {variantName(key, t)}
                    {variantId === winnerVariantId ? (
                      <Badge tone="success">
                        <Trophy className="size-3" aria-hidden />
                        {t("operator.experiments.winner")}
                      </Badge>
                    ) : null}
                  </span>
                  <span className="block whitespace-pre-line">{contentText(content, t)}</span>
                  {explanation ? <span className="block type-label">{t("operator.experiments.aiReason", { reason: explanation })}</span> : null}
                  <VariantActions experimentId={id} variantId={variantId} name={variantName(key, t)} open={open} isWinner={variantId === winnerVariantId} />
                </Td>
                <Td numeric className="align-top">
                  {format.number(results.impressions)}
                </Td>
                <Td numeric className="align-top">
                  {format.number(results.clicks)}
                </Td>
                <Td numeric className="align-top">
                  {format.number(results.conversions)}
                </Td>
                <Td numeric className="align-top">
                  {stats.conversionRate === null ? "–" : format.percent(stats.conversionRate)}
                </Td>
                {showStats ? (
                  <>
                    <Td numeric className="whitespace-nowrap align-top">
                      {results.impressions === 0 ? "–" : `${format.percent(stats.interval95[0])}–${format.percent(stats.interval95[1])}`}
                    </Td>
                    <Td numeric className="align-top">
                      {variants.length < 2 || results.impressions === 0 ? "–" : probabilityText(stats.probabilityBest, format)}
                    </Td>
                  </>
                ) : null}
                <Td numeric className="whitespace-nowrap align-top">
                  {results.impressions === 0 ? "–" : t("operator.seconds", { value: format.number(Math.round(results.dwellMs / results.impressions / 100) / 10) })}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Section>
      {open && isAgentEnabled("optimizer") ? (
        <Notice className="mt-4">{t("operator.experiments.rule", { views: format.number(MIN_IMPRESSIONS), probability: format.percent(MIN_PROBABILITY) })}</Notice>
      ) : null}
    </>
  );
}
