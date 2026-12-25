import { OptimizationStatus } from "@prisma/client";

import { compareRoute, type RouteComparison } from "@/lib/monitoring/performance";
import { isPerformanceDataConfigured } from "@/lib/monitoring/posthog-query";

import { agentDb } from "./agent-db";
import { isAgentEnabled } from "./flags";
import { dispatchEvent } from "./orchestrator";
import { withdrawHarmful } from "./recoveryAgent";

const HOUR = 3_600_000;
/** A change is measured once it has been live for a day, over at most a week on each side. */
const MIN_HOURS = 24;
const MAX_HOURS = 168;
/** After this the comparison no longer changes: what lacks visits by then stays unmeasured. */
const GIVE_UP_HOURS = MAX_HOURS + 24;
const MIN_SAMPLES = 50;
const BATCH = 20;

export type Evaluation = { recommendationId: string; route: string; impact: number };

/** Mean improvement of p95 LCP and INP: 0.1 means ten percent faster. Null without enough visits on both sides. */
export const impactOf = ({ samplesBefore, samplesAfter, ...metrics }: RouteComparison): number | null => {
  if (samplesBefore < MIN_SAMPLES || samplesAfter < MIN_SAMPLES) return null;
  const changes = [
    [metrics.lcpBefore, metrics.lcpAfter],
    [metrics.inpBefore, metrics.inpAfter],
  ].flatMap(([before, after]) => (before && after !== null ? [(before - after) / before] : []));
  if (changes.length === 0) return null;
  return Number((changes.reduce((sum, change) => sum + change, 0) / changes.length).toFixed(4));
};

const dueRecommendations = (now: Date) =>
  agentDb.optimizationLog.findMany({
    where: {
      status: OptimizationStatus.APPLIED,
      evaluatedAt: null,
      appliedAt: { lte: new Date(now.getTime() - MIN_HOURS * HOUR), gte: new Date(now.getTime() - GIVE_UP_HOURS * HOUR) },
    },
    orderBy: { appliedAt: "asc" },
    take: BATCH,
    select: { id: true, route: true, appliedAt: true },
  });

const evaluate = async ({ id, route, appliedAt }: Awaited<ReturnType<typeof dueRecommendations>>[number], now: Date): Promise<Evaluation | null> => {
  const hours = Math.min(MAX_HOURS, Math.floor((now.getTime() - appliedAt!.getTime()) / HOUR));
  const impact = impactOf(await compareRoute(route, appliedAt!, hours));
  if (impact === null) return null;
  const evaluation = { recommendationId: id, route, impact };
  return agentDb.$transaction(async (tx) => {
    const { count } = await tx.optimizationLog.updateMany({
      where: { id, status: OptimizationStatus.APPLIED, evaluatedAt: null },
      data: { deltaImpact: impact, evaluatedAt: now },
    });
    if (count === 0) return null;
    await dispatchEvent({ type: "evaluation", source: "learning", traceId: id, payload: evaluation }, tx);
    return evaluation;
  });
};

export type LearningResult = { evaluations: Evaluation[]; withdrawn: number };

/** Measures what finished changes did, once each, and has the harmful ones withdrawn. */
export const runLearningCycle = async (now = new Date()): Promise<LearningResult> => {
  if (!isAgentEnabled("learning") || !isPerformanceDataConfigured()) return { evaluations: [], withdrawn: 0 };
  const evaluations: Evaluation[] = [];
  for (const due of await dueRecommendations(now)) {
    const evaluation = await evaluate(due, now);
    if (evaluation) evaluations.push(evaluation);
  }
  return { evaluations, withdrawn: await withdrawHarmful() };
};

export type RouteResult = { route: string; measured: number; averageImpact: number; improved: number; withdrawn: number; lastMeasuredAt: Date | null };

/** What the measured changes achieved per route. Computed from the recommendations, so there is no second copy to go stale. */
export const listRouteResults = async (): Promise<RouteResult[]> => {
  const rows = await agentDb.optimizationLog.findMany({
    where: { evaluatedAt: { not: null } },
    orderBy: { evaluatedAt: "desc" },
    take: 1_000,
    select: { route: true, deltaImpact: true, rollback: true, evaluatedAt: true },
  });
  return [...Map.groupBy(rows, ({ route }) => route)].map(([route, results]) => ({
    route,
    measured: results.length,
    averageImpact: results.reduce((sum, { deltaImpact }) => sum + deltaImpact, 0) / results.length,
    improved: results.filter(({ deltaImpact }) => deltaImpact > 0).length,
    withdrawn: results.filter(({ rollback }) => rollback).length,
    lastMeasuredAt: results[0].evaluatedAt,
  }));
};

export const measuredImpactByRoute = async (routes: string[]): Promise<Map<string, number>> => {
  const groups = await agentDb.optimizationLog.groupBy({
    by: ["route"],
    where: { route: { in: routes }, evaluatedAt: { not: null } },
    _avg: { deltaImpact: true },
  });
  return new Map(groups.map(({ route, _avg }) => [route, _avg.deltaImpact ?? 0]));
};
