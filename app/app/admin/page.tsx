import { AutoActionStatus, OptimizationStatus } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { Badge, Card, CardBody, CardHeader, PageHeader, type Tone } from "@/components/ui/Card";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { isAgentEnabled } from "@/lib/ai/flags";
import { isAiConfigured } from "@/lib/ai/invoice-draft";
import { getLoopState } from "@/lib/ai/loop";
import { lastActivity } from "@/lib/ai/orchestrator";
import type { AgentRole } from "@/lib/ai/protocol";
import { db } from "@/lib/db";
import { loadOperatorPage } from "@/lib/devtools/operator-page";
import { federationState } from "@/lib/federation/bus";
import { getI18n } from "@/lib/i18n/server";
import { isPerformanceDataConfigured } from "@/lib/monitoring/posthog-query";
import { getUptime24h } from "@/lib/monitoring/uptime";

type AgentState = "on" | "off" | "needs_ai" | "needs_posthog" | "not_configured";

const TONES: Record<AgentState, Tone> = { on: "success", off: "neutral", needs_ai: "warning", needs_posthog: "warning", not_configured: "warning" };

const agentStates = (): Array<{ role: AgentRole; setting: string; state: AgentState }> => {
  const posthog = isPerformanceDataConfigured();
  const optimizer: AgentState = !isAgentEnabled("optimizer") ? "off" : !isAiConfigured() ? "needs_ai" : posthog ? "on" : "needs_posthog";
  const learning: AgentState = !isAgentEnabled("learning") ? "off" : posthog ? "on" : "needs_posthog";
  const federation = federationState();
  return [
    { role: "optimizer", setting: "ENABLE_AI_OPTIMIZER", state: optimizer },
    { role: "governance", setting: "ENABLE_AI_OPTIMIZER", state: isAgentEnabled("optimizer") ? "on" : "off" },
    { role: "learning", setting: "ENABLE_AI_LEARNING", state: learning },
    { role: "recovery", setting: "ENABLE_AI_LEARNING", state: learning },
    { role: "insight", setting: "ENABLE_AI_LEARNING", state: learning === "on" && !isAiConfigured() ? "needs_ai" : learning },
    { role: "federation", setting: "ENABLE_AI_FEDERATION", state: federation === "ready" ? "on" : federation === "disabled" ? "off" : "not_configured" },
  ];
};

const loadNow = async () => {
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const [loop, open, actions, uptime, flags] = await Promise.all([
    getLoopState(),
    db.optimizationLog.count({ where: { status: OptimizationStatus.PENDING } }),
    db.aiAutoAction.count({ where: { createdAt: { gte: weekAgo }, status: { not: AutoActionStatus.failed } } }),
    getUptime24h(),
    db.featureFlag.count(),
  ]);
  return { loop, open, actions, flags, addresses: uptime.length, down: uptime.filter(({ latest }) => latest?.status === "DOWN").length };
};

const Figure = ({ href, label, children }: { href: string; label: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 last:border-b-0">
    <dt className="text-sm">
      <Link href={href} className="text-primary-ink underline-offset-2 hover:underline">
        {label}
      </Link>
    </dt>
    <dd className="text-sm font-medium tabular-nums">{children}</dd>
  </div>
);

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("operator.title") };
}

export default async function AdminPage() {
  const { t, format } = await loadOperatorPage();
  const [now, activity] = await Promise.all([loadNow(), lastActivity()]);
  return (
    <>
      <PageHeader title={t("operator.title")} description={t("operator.description")} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <CardHeader title={t("operator.overview.agents")} description={t("operator.overview.agentsHint")} />
          <Table label={t("operator.overview.agents")}>
            <thead>
              <tr>
                <Th>{t("operator.overview.agent")}</Th>
                <Th>{t("operator.overview.state")}</Th>
                <Th className="max-md:hidden">{t("operator.overview.switch")}</Th>
                <Th className="max-sm:hidden">{t("operator.overview.last")}</Th>
              </tr>
            </thead>
            <tbody>
              {agentStates().map(({ role, setting, state }) => (
                <Tr key={role}>
                  <Td className="min-w-48">
                    <span className="font-medium">{t(`operator.overview.names.${role}`)}</span>
                    <span className="block text-xs text-muted">{t(`operator.overview.tasks.${role}`)}</span>
                  </Td>
                  <Td>
                    <Badge tone={TONES[state]}>{t(`operator.overview.states.${state}`)}</Badge>
                  </Td>
                  <Td className="font-mono text-xs text-muted max-md:hidden">{setting}</Td>
                  <Td className="whitespace-nowrap text-muted max-sm:hidden">{format.dateTime(activity[role], t("operator.never"))}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title={t("operator.overview.now")} />
          <CardBody className="py-1.5 sm:py-1.5">
            <dl>
              <Figure href="/devtools/ai-autonomy" label={t("operator.overview.loop")}>
                {t(now.loop.running ? "operator.autonomy.running" : now.loop.enabled ? "operator.autonomy.paused" : "operator.autonomy.off")}
              </Figure>
              <Figure href="/devtools/ai-tuning?status=PENDING" label={t("operator.overview.open")}>
                {format.number(now.open)}
              </Figure>
              <Figure href="/app/admin/auto-actions" label={t("operator.overview.actions")}>
                {format.number(now.actions)}
              </Figure>
              <Figure href="/app/admin/uptime" label={t("operator.overview.down")}>
                {t("operator.overview.downOf", { down: now.down, total: now.addresses })}
              </Figure>
              <Figure href="/app/admin/feature-flags" label={t("operator.overview.flags")}>
                {format.number(now.flags)}
              </Figure>
            </dl>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
