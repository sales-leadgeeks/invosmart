import { FlaskConical } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Pagination } from "@/components/lists/Pagination";
import { probabilityText } from "@/components/operator/text";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/Card";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { listExperiments, type Experiment } from "@/lib/ai/experiments";
import { loadOperatorPage } from "@/lib/devtools/operator-page";
import { getI18n } from "@/lib/i18n/server";
import { parseListQuery, type SearchParams } from "@/lib/lists";

import { contentText, STATUS_TONES } from "./content";
import { NewExperiment } from "./NewExperiment";

const BASE_PATH = "/app/admin/experiments";

/** The winner, or the variant that leads so far once there is anything to compare. */
const frontRunner = ({ variants, winnerVariantId }: Experiment) => {
  if (winnerVariantId !== null) return variants.find(({ id }) => id === winnerVariantId) ?? null;
  if (variants.length < 2 || variants.some(({ results }) => results.impressions === 0)) return null;
  return variants.reduce((best, variant) => (variant.stats.probabilityBest > best.stats.probabilityBest ? variant : best));
};

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("operator.experiments.title") };
}

export default async function ExperimentsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format }, params] = await Promise.all([loadOperatorPage(), searchParams]);
  const { experiments, pagination } = await listExperiments(parseListQuery(params, ["id"], { sort: "id", dir: "desc" }));
  return (
    <>
      <PageHeader title={t("operator.experiments.title")} description={t("operator.experiments.description")} actions={<NewExperiment />} />
      <Card>
        {pagination.total === 0 ? (
          <EmptyState icon={<FlaskConical aria-hidden />} title={t("operator.experiments.empty")} description={t("operator.experiments.newHint")} />
        ) : (
          <Table label={t("operator.experiments.title")}>
            <thead>
              <tr>
                <Th>{t("operator.experiments.experiment")}</Th>
                <Th>{t("common.status")}</Th>
                <Th className="max-sm:hidden">{t("operator.experiments.leader")}</Th>
                <Th numeric className="max-sm:hidden">
                  {t("operator.experiments.variants")}
                </Th>
                <Th numeric>{t("operator.experiments.views")}</Th>
                <Th className="max-md:hidden">{t("operator.experiments.started_on")}</Th>
              </tr>
            </thead>
            <tbody>
              {experiments.map((experiment) => {
                const front = frontRunner(experiment);
                return (
                  <Tr key={experiment.id}>
                    <Td className="min-w-40">
                      <Link href={`${BASE_PATH}/${experiment.id}`} className="font-medium text-primary-ink underline-offset-2 hover:underline">
                        {t("operator.experiments.name", { id: experiment.id })}
                      </Link>
                      <span className="block text-xs text-muted">
                        {t(`operator.experiments.axis.${experiment.axis}`)}, {t("operator.experiments.content", { content: experiment.contentId })}
                      </span>
                    </Td>
                    <Td>
                      <Badge tone={STATUS_TONES[experiment.status]}>{t(`operator.experiments.status.${experiment.status}`)}</Badge>
                    </Td>
                    <Td className="min-w-44 max-w-80 max-sm:hidden">
                      {front ? (
                        <>
                          <span className="line-clamp-2">{contentText(front.content, t)}</span>
                          <span className="block text-xs text-muted">
                            {t("operator.experiments.best")}: {probabilityText(front.stats.probabilityBest, format)}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted">–</span>
                      )}
                    </Td>
                    <Td numeric className="max-sm:hidden">
                      {format.number(experiment.variants.length)}
                    </Td>
                    <Td numeric>{format.number(experiment.variants.reduce((sum, { results }) => sum + results.impressions, 0))}</Td>
                    <Td className="whitespace-nowrap text-muted max-md:hidden">{format.date(experiment.startAt)}</Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
        <Pagination info={pagination} basePath={BASE_PATH} params={params} t={t} />
      </Card>
    </>
  );
}
