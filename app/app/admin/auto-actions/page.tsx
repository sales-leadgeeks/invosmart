import type { AiAutoAction, AutoActionStatus } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";

import { NoResults } from "@/components/lists/NoResults";
import { Pagination } from "@/components/lists/Pagination";
import { StatusTabs } from "@/components/lists/StatusTabs";
import { probabilityText } from "@/components/operator/text";
import { ButtonLink } from "@/components/ui/Button";
import { Badge, EmptyState, PageHeader, Section, type Tone } from "@/components/ui/Section";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { listAutoActions, type AutoActionRow } from "@/lib/ai/auto-actions";
import { agentRoleSchema } from "@/lib/ai/protocol";
import { db } from "@/lib/db";
import { loadOperatorPage } from "@/lib/devtools/operator-page";
import type { Translate } from "@/lib/i18n/core";
import type { Formatter } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { firstParam, listHref, parseListQuery, type SearchParams } from "@/lib/lists";

import { variantName } from "../experiments/content";
import { ActionButton } from "./ActionButton";

const BASE_PATH = "/app/admin/auto-actions";

const TONES: Record<AutoActionStatus, Tone> = { applied: "success", reverted: "neutral", failed: "danger" };

const TABS = [undefined, "applied", "reverted"] as const;

type Text = { t: Translate; format: Formatter };

const agentName = (agent: string | null, t: Translate) => {
  const role = agentRoleSchema.safeParse(agent).data;
  return role ? t(`operator.overview.names.${role}`) : null;
};

const Target = ({ action: { target, experimentId }, t }: { action: AiAutoAction; t: Translate }) => {
  const id = target?.startsWith("recommendation:") ? target.slice("recommendation:".length) : null;
  if (id) {
    return (
      <Link href={`/devtools/ai-tuning?q=${encodeURIComponent(id)}`} className="ink-link">
        {t("operator.actions.recommendation")}
      </Link>
    );
  }
  if (experimentId === null) return "–";
  return (
    <Link href={`/app/admin/experiments/${experimentId}`} className="ink-link">
      {t("operator.actions.experiment", { id: experimentId })}
    </Link>
  );
};

const evidenceLines = ({ evidence, reason }: AiAutoAction, { t, format }: Text): string[] => {
  const { impact, probability, impressions } = (evidence ?? {}) as Record<string, number | undefined>;
  return [
    ...(impact === undefined ? [] : [t("operator.actions.evidence.impact", { value: format.percent(Math.abs(impact)) })]),
    ...(probability === undefined ? [] : [t("operator.actions.evidence.probability", { value: probabilityText(probability, format) })]),
    ...(impressions === undefined ? [] : [t("operator.actions.evidence.impressions", { value: format.number(impressions) })]),
    ...(evidence === null && reason ? [reason] : []),
  ];
};

const stateText = (state: unknown, { variant }: AutoActionRow, t: Translate): string => {
  const { status, rollback, winnerVariantId } = (state ?? {}) as { status?: string; rollback?: boolean; winnerVariantId?: number | null };
  if (!status) return "–";
  if (rollback) return t("operator.recommendations.withdrawn");
  const name = (t as (key: string) => string)(`operator.actions.states.${status}`);
  if (winnerVariantId === undefined) return name;
  return `${name}, ${winnerVariantId === null || !variant ? t("operator.actions.noWinner") : t("operator.actions.winner", { name: variantName(variant.variantKey, t) })}`;
};

/** Emails of the operators named in the list. */
const loadPeople = async (actions: AiAutoAction[]): Promise<Map<string, string>> => {
  const ids = [...new Set(actions.flatMap(({ statusChangedBy }) => statusChangedBy ?? []))];
  const users = ids.length > 0 ? await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, email: true } }) : [];
  return new Map(users.map(({ id, email }) => [id, email]));
};

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("operator.actions.title") };
}

export default async function AutoActionsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t, format }, params] = await Promise.all([loadOperatorPage(), searchParams]);
  const status = TABS.find((tab) => tab === firstParam(params.status));
  const { page, pageSize } = parseListQuery(params, ["id"], { sort: "id", dir: "desc" });
  const { actions, pagination } = await listAutoActions({ status, page, pageSize });
  const people = await loadPeople(actions);
  return (
    <>
      <PageHeader title={t("operator.actions.title")} description={t("operator.actions.description")} />
      <Section>
        <StatusTabs
          label={t("common.status")}
          tabs={TABS.map((tab) => ({
            key: tab ?? "all",
            label: t(`operator.actions.${tab ?? "all"}`),
            href: listHref(BASE_PATH, {}, { status: tab }),
            current: tab === status,
          }))}
        />
        {actions.length === 0 ? (
          status ? (
            <NoResults t={t} href={BASE_PATH} />
          ) : (
            <EmptyState title={t("operator.actions.empty")} description={t("operator.actions.emptyHint")} action={<ButtonLink href="/devtools/ai-autonomy" variant="secondary">{t("operator.nav.autonomy")}</ButtonLink>} />
          )
        ) : (
          <Table label={t("operator.actions.title")}>
            <thead>
              <tr>
                <Th>{t("operator.actions.action")}</Th>
                <Th>{t("operator.actions.record")}</Th>
                <Th>{t("operator.actions.why")}</Th>
                <Th>{t("operator.actions.change")}</Th>
                <Th>{t("common.status")}</Th>
              </tr>
            </thead>
            <tbody>
              {actions.map((action) => (
                <Tr key={action.id}>
                  <Td className="min-w-44 align-top">
                    <span className="font-medium">{t(`operator.actions.types.${action.actionType}`)}</span>
                    <span className="block type-label">
                      {[agentName(action.agent, t), format.dateTime(action.createdAt)].filter(Boolean).join(", ")}
                    </span>
                    {action.previousState && action.status !== "failed" ? <ActionButton id={action.id} status={action.status} /> : null}
                  </Td>
                  <Td className="whitespace-nowrap align-top">
                    <Target action={action} t={t} />
                  </Td>
                  <Td className="min-w-44 align-top">
                    {evidenceLines(action, { t, format }).map((line) => (
                      <span key={line} className="block">
                        {line}
                      </span>
                    ))}
                  </Td>
                  <Td className="min-w-44 align-top text-xs">
                    {action.previousState ? (
                      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
                        <dt className="type-label">{t("operator.actions.before")}</dt>
                        <dd>{stateText(action.previousState, action, t)}</dd>
                        <dt className="type-label">{t("operator.actions.after")}</dt>
                        <dd>{stateText(action.newState, action, t)}</dd>
                      </dl>
                    ) : (
                      <span className="text-muted">{t("operator.actions.noState")}</span>
                    )}
                  </Td>
                  <Td className="align-top">
                    <Badge tone={TONES[action.status]}>{t(`operator.actions.${action.status}`)}</Badge>
                    {action.statusChangedAt ? (
                      <span className="mt-1 block max-w-56 type-label">
                        {t("operator.actions.statusBy", { date: format.dateTime(action.statusChangedAt), person: people.get(action.statusChangedBy ?? "") ?? action.statusChangedBy ?? "–" })}
                        {action.statusChangeReason ? <span className="block">{action.statusChangeReason}</span> : null}
                      </span>
                    ) : null}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        <Pagination info={pagination} basePath={BASE_PATH} params={params} t={t} />
      </Section>
    </>
  );
}
