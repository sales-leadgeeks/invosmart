import type { OptimizationStatus, PolicyStatus } from "@prisma/client";
import { Download, Lightbulb } from "lucide-react";
import type { Metadata } from "next";

import { ListToolbar } from "@/components/lists/ListToolbar";
import { Pagination } from "@/components/lists/Pagination";
import { AgentOffNotice, NeedsAiNotice, NeedsPosthogNotice } from "@/components/operator/notices";
import { impactText } from "@/components/operator/text";
import { ButtonLink } from "@/components/ui/Button";
import { Badge, Card, EmptyState, PageHeader, type Tone } from "@/components/ui/Card";
import { isAgentEnabled } from "@/lib/ai/flags";
import { isAiConfigured } from "@/lib/ai/invoice-draft";
import { listRecommendations, type RecommendationRow } from "@/lib/ai/optimizer";
import { POLICY_REASONS } from "@/lib/ai/policy";
import { parseRecommendationFilter } from "@/lib/ai/recommendation-filter";
import { getTrustReport, type TrustReport } from "@/lib/ai/trustScore";
import { db } from "@/lib/db";
import { loadOperatorPage } from "@/lib/devtools/operator-page";
import type { Translate } from "@/lib/i18n/core";
import type { Formatter } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { listHref, parseListQuery, type SearchParams } from "@/lib/lists";
import { isPerformanceDataConfigured } from "@/lib/monitoring/posthog-query";

import { CollectButton } from "./CollectButton";
import { RecommendationActions } from "./RecommendationActions";

const BASE_PATH = "/devtools/ai-tuning";
const FILTERS = ["q", "status", "policy", "from", "to"] as const;
const DAY = 86_400_000;

const STATUS_TONES: Record<OptimizationStatus, Tone> = { PENDING: "info", APPLIED: "success", REJECTED: "neutral" };
const POLICY_TONES: Record<PolicyStatus, Tone> = { ALLOWED: "neutral", REVIEW: "warning", BLOCKED: "danger" };

type Text = { t: Translate; format: Formatter };

/** Rows from before the reason codes hold a sentence instead. */
const policyReasons = (stored: string | null, t: Translate): string[] =>
  (stored ?? "").split(",").flatMap((part) => {
    const code = POLICY_REASONS.find((reason) => reason === part);
    return code ? [t(`operator.recommendations.reasons.${code}`)] : [];
  });

const measuredText = ({ status, rollback, evaluatedAt, deltaImpact, appliedAt }: RecommendationRow, { t, format }: Text): string | null => {
  if (evaluatedAt) return impactText(deltaImpact, { t, format });
  if (status !== "APPLIED" || rollback || !appliedAt) return null;
  return t(Date.now() - appliedAt.getTime() < 8 * DAY ? "operator.recommendations.waiting" : "operator.recommendations.unmeasured");
};

const TrustLine = ({ trust, t, format }: Text & { trust: TrustReport | null }) => (
  <div className="text-sm">
    <span className="font-medium">{t("operator.recommendations.trust")}: </span>
    {trust ? (
      <>
        <span className="font-semibold tabular-nums">{t("operator.points", { value: trust.trustScore })}</span>
        <span className="block text-xs text-muted">
          {t("operator.recommendations.trustHint", {
            success: format.percent(trust.successRate),
            withdrawn: format.percent(trust.withdrawnRate),
            blocked: format.percent(trust.blockedRate),
          })}
        </span>
      </>
    ) : (
      <span className="text-muted">{t("operator.recommendations.trustNone")}</span>
    )}
  </div>
);

const ExportLinks = ({ params, t }: { params: SearchParams; t: Translate }) => (
  <div className="flex gap-2">
    {(["xlsx", "csv"] as const).map((fileFormat) => (
      <ButtonLink
        key={fileFormat}
        variant="secondary"
        size="sm"
        prefetch={false}
        href={listHref("/api/devtools/recommendations/export", params, { page: null, format: fileFormat })}
        icon={<Download className="size-4" aria-hidden />}
      >
        {t(fileFormat === "xlsx" ? "operator.recommendations.exportXlsx" : "operator.recommendations.exportCsv")}
      </ButtonLink>
    ))}
  </div>
);

type ItemProps = Text & { row: RecommendationRow; person: string | undefined; canExplain: boolean };

const Recommendation = ({ row, person, canExplain, t, format }: ItemProps) => {
  const [explanation] = row.explanations;
  const basis = Array.isArray(explanation?.dataBasis) ? explanation.dataBasis.map(String) : [];
  const measured = measuredText(row, { t, format });
  const reasons = policyReasons(row.policyReason, t).join(" ");
  return (
    <li className="flex flex-col gap-3 border-b border-line px-4 py-4 last:border-b-0 sm:px-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto break-all font-mono text-sm">{row.route}</h2>
        {row.policyStatus === "ALLOWED" ? null : <Badge tone={POLICY_TONES[row.policyStatus]}>{t(`operator.recommendations.policyStatus.${row.policyStatus}`)}</Badge>}
        <Badge tone={row.rollback ? "danger" : STATUS_TONES[row.status]}>
          {row.rollback ? t("operator.recommendations.withdrawn") : t(`operator.recommendations.status.${row.status}`)}
        </Badge>
      </div>
      <p className="max-w-prose text-sm">{row.change}</p>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))]">
        <div>
          <dt className="text-xs text-muted">{t("operator.recommendations.expected")}</dt>
          <dd>{row.impact}</dd>
        </div>
        {measured ? (
          <div>
            <dt className="text-xs text-muted">{t("operator.recommendations.measured")}</dt>
            <dd>{measured}</dd>
          </div>
        ) : null}
        <div>
          <dt className="text-xs text-muted">{t("operator.recommendations.confidence")}</dt>
          <dd className="tabular-nums">{format.percent(row.confidence)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{t("operator.recommendations.created")}</dt>
          <dd>{format.dateTime(row.createdAt)}</dd>
        </div>
        {row.status !== "PENDING" ? (
          <div>
            <dt className="text-xs text-muted">{t("operator.recommendations.decidedBy")}</dt>
            <dd className="break-all">{person ?? row.actor}</dd>
          </div>
        ) : null}
      </dl>
      {row.rollback ? <p className="text-sm text-danger">{t("operator.recommendations.withdrawnHint")}</p> : null}
      {reasons ? <p className="text-sm text-muted">{reasons}</p> : null}
      {explanation ? (
        <div className="rounded-lg border border-line bg-raised px-3 py-2 text-sm">
          <p>{explanation.why}</p>
          {explanation.context ? (
            <p className="mt-1 text-muted">
              {t("operator.recommendations.context")}: {explanation.context}
            </p>
          ) : null}
          {basis.length > 0 ? (
            <p className="mt-1 text-xs text-muted">
              {t("operator.recommendations.basis")}: {basis.join("; ")}
            </p>
          ) : null}
        </div>
      ) : null}
      <RecommendationActions id={row.id} route={row.route} open={row.status === "PENDING"} blocked={row.policyStatus === "BLOCKED"} canExplain={canExplain && row.status === "PENDING" && !explanation} />
    </li>
  );
};

const loadPeople = async (rows: RecommendationRow[]): Promise<Map<string, string>> => {
  const users = await db.user.findMany({ where: { id: { in: [...new Set(rows.map(({ actor }) => actor))] } }, select: { id: true, email: true } });
  return new Map(users.map(({ id, email }) => [id, email]));
};

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("operator.recommendations.title") };
}

export default async function RecommendationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format }, params] = await Promise.all([loadOperatorPage(), searchParams]);
  const { page, pageSize } = parseListQuery(params, ["createdAt"], { sort: "createdAt", dir: "desc" });
  const [{ recommendations, pagination }, trust] = await Promise.all([listRecommendations(parseRecommendationFilter(params), { page, pageSize }), getTrustReport()]);
  const people = await loadPeople(recommendations);

  const enabled = isAgentEnabled("optimizer");
  const [posthog, ai] = [isPerformanceDataConfigured(), isAiConfigured()];
  const filtered = FILTERS.some((name) => params[name]);
  const empty = pagination.total === 0 && !filtered;
  return (
    <>
      <PageHeader
        title={t("operator.recommendations.title")}
        description={t("operator.recommendations.description")}
        actions={enabled && posthog && ai ? <CollectButton /> : null}
      />
      {enabled ? null : <AgentOffNotice t={t} name="ENABLE_AI_OPTIMIZER" />}
      {enabled && !posthog ? <NeedsPosthogNotice t={t} /> : null}
      {enabled && !ai ? <NeedsAiNotice t={t} /> : null}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <TrustLine trust={trust} t={t} format={format} />
          {empty ? null : <ExportLinks params={params} t={t} />}
        </div>
        {empty ? (
          <EmptyState icon={<Lightbulb aria-hidden />} title={t("operator.recommendations.empty")} />
        ) : (
          <>
            <ListToolbar
              searchLabel={t("operator.recommendations.search")}
              filters={[
                {
                  kind: "select",
                  name: "status",
                  label: t("common.status"),
                  options: (["PENDING", "APPLIED", "REJECTED"] as const).map((value) => ({ value, label: t(`operator.recommendations.status.${value}`) })),
                },
                {
                  kind: "select",
                  name: "policy",
                  label: t("operator.recommendations.policy"),
                  options: (["ALLOWED", "REVIEW", "BLOCKED"] as const).map((value) => ({ value, label: t(`operator.recommendations.policyStatus.${value}`) })),
                },
                { kind: "date", name: "from", label: t("operator.recommendations.from") },
                { kind: "date", name: "to", label: t("operator.recommendations.to") },
              ]}
            />
            {recommendations.length === 0 ? (
              <EmptyState title={t("lists.noResults")} description={t("lists.noResultsDescription")} />
            ) : (
              <ul>
                {recommendations.map((row) => (
                  <Recommendation key={row.id} row={row} person={people.get(row.actor)} canExplain={enabled && ai} t={t} format={format} />
                ))}
              </ul>
            )}
          </>
        )}
        <Pagination info={pagination} basePath={BASE_PATH} params={params} t={t} />
      </Card>
    </>
  );
}
