import type { Metadata } from "next";

import { LineChart, type LinePoint } from "@/components/charts/LineChart";
import { AgentOffNotice } from "@/components/operator/notices";
import { impactText } from "@/components/operator/text";
import { ButtonLink } from "@/components/ui/Button";
import { Badge, EmptyState, PageHeader, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { getLoopState, type LoopState } from "@/lib/ai/loop";
import { listEvents, type StoredAgentEvent } from "@/lib/ai/orchestrator";
import type { AgentEventType } from "@/lib/ai/protocol";
import { getTrustReport } from "@/lib/ai/trustScore";
import { loadOperatorPage } from "@/lib/devtools/operator-page";
import type { Translate } from "@/lib/i18n/core";
import type { Formatter } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

import { LoopControls } from "./LoopControls";

const DAY = 86_400_000;
/** Every run reports the trust score, so those only appear in the chart. */
const ACTIVITY: AgentEventType[] = ["recommendation", "policy_update", "evaluation", "insight_report", "recovery_action", "federation_sync"];
const CHART_POINTS = 200;

type Text = { t: Translate; format: Formatter };

const describeEvent = (event: StoredAgentEvent, { t, format }: Text): string => {
  switch (event.type) {
    case "recommendation":
      return t("operator.autonomy.types.recommendation", { route: event.payload.route });
    case "policy_update":
      return t(`operator.autonomy.types.policy_update.${event.payload.status}`, { route: event.payload.route });
    case "evaluation":
      return t("operator.autonomy.types.evaluation", { route: event.payload.route, impact: impactText(event.payload.impact, { t, format }) });
    case "insight_report":
      return event.payload.text;
    case "recovery_action":
      return event.payload.action === "withdraw"
        ? t("operator.autonomy.types.withdraw")
        : t("operator.autonomy.types.alert", { before: event.payload.trustBefore ?? "–", after: event.payload.trustAfter ?? "–" });
    case "trust_report":
      return t("operator.autonomy.types.trust_report", { score: event.payload.trustScore });
    case "federation_sync": {
      const { direction, delivered, peer } = event.payload;
      return t(`operator.autonomy.types.${direction === "received" ? "received" : delivered ? "sent" : "sent_failed"}`, { peer });
    }
  }
};

const stateKey = ({ enabled, paused }: LoopState) => (!enabled ? "off" : paused ? "paused" : "running");

/** Oldest first. A week of five-minute reports is more than a chart can show, so only every n-th is kept. */
const loadTrustHistory = async (): Promise<LinePoint[]> => {
  const reports = await listEvents({ types: ["trust_report"], since: new Date(Date.now() - 7 * DAY), limit: 2_100 });
  const step = Math.ceil(reports.length / CHART_POINTS);
  return reports
    .filter((_, index) => index % step === 0)
    .flatMap((event) => (event.type === "trust_report" ? [{ at: event.createdAt.toISOString(), values: [event.payload.trustScore] }] : []))
    .reverse();
};

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("operator.autonomy.title") };
}

export default async function AutonomyPage() {
  const { t, format } = await loadOperatorPage();
  const [loop, trust, history, events] = await Promise.all([
    getLoopState(),
    getTrustReport(),
    loadTrustHistory(),
    listEvents({ types: ACTIVITY, limit: 50 }),
  ]);
  const state = stateKey(loop);
  return (
    <>
      <PageHeader
        title={t("operator.autonomy.title")}
        description={t("operator.autonomy.description")}
        actions={loop.enabled ? <LoopControls paused={loop.paused} /> : null}
      />
      {loop.enabled ? null : <AgentOffNotice t={t} name="ENABLE_AI_AUTONOMY" />}
      <div className="grid items-start gap-x-12 gap-y-10 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <Section>
          <SectionBody>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="type-label">{t("common.status")}</dt>
                <dd className="mt-1">
                  <Badge tone={state === "running" ? "success" : "neutral"}>{t(`operator.autonomy.${state}`)}</Badge>
                </dd>
              </div>
              <div>
                <dt className="type-label">{t("operator.autonomy.trust")}</dt>
                <dd className="mt-1 font-medium tabular-nums">{trust ? t("operator.points", { value: trust.trustScore }) : "–"}</dd>
              </div>
              <div>
                <dt className="type-label">{t("operator.autonomy.lastRun")}</dt>
                <dd className="mt-1">{format.dateTime(loop.lastRunAt, t("operator.never"))}</dd>
              </div>
              <div>
                <dt className="type-label">{t("operator.autonomy.nextRun")}</dt>
                <dd className="mt-1">{format.dateTime(loop.nextRunAt)}</dd>
              </div>
              {loop.lastResult ? (
                <div className="col-span-2">
                  <dt className="type-label">{t("operator.autonomy.lastResult")}</dt>
                  <dd className="mt-1">
                    {t("operator.autonomy.result", {
                      evaluated: loop.lastResult.evaluated,
                      withdrawn: loop.lastResult.withdrawn,
                      experiments: loop.lastResult.experimentsCompleted,
                    })}
                    {loop.lastResult.trustAlert ? <span className="mt-1 block text-danger">{t("operator.autonomy.trustAlert")}</span> : null}
                  </dd>
                </div>
              ) : null}
            </dl>
          </SectionBody>
        </Section>
        <Section>
          {history.length === 0 ? (
            <EmptyState title={t("operator.autonomy.noTrust")} description={t("operator.autonomy.noTrustHint")} action={<ButtonLink href="/devtools/ai-tuning" variant="secondary">{t("operator.nav.recommendations")}</ButtonLink>} />
          ) : (
            <SectionBody>
              <LineChart title={t("operator.autonomy.trustHistory")} unit="points" series={[t("operator.autonomy.trust")]} points={history} />
            </SectionBody>
          )}
        </Section>
      </div>
      <Section className="mt-5">
        <SectionHeader title={t("operator.autonomy.events")} />
        {events.length === 0 ? (
          <EmptyState title={t("operator.autonomy.noEvents")} description={t("operator.autonomy.noEventsHint")} action={<ButtonLink href="/app/admin" variant="secondary">{t("operator.nav.overview")}</ButtonLink>} />
        ) : (
          <Table label={t("operator.autonomy.events")}>
            <thead>
              <tr>
                <Th>{t("operator.autonomy.time")}</Th>
                <Th>{t("operator.autonomy.agent")}</Th>
                <Th>{t("operator.autonomy.event")}</Th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <Tr key={event.id}>
                  <Td className="whitespace-nowrap">{format.dateTime(event.createdAt)}</Td>
                  <Td>{t(`operator.overview.names.${event.source}`)}</Td>
                  <Td className="min-w-56">{describeEvent(event, { t, format })}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Section>
    </>
  );
}
