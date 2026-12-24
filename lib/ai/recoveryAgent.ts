import { AutoActionType, OptimizationStatus } from "@prisma/client";

import { sendOperatorAlert } from "@/lib/monitoring/operator-alerts";

import { agentDb } from "./agent-db";
import { applyAutoAction } from "./auto-actions";
import { dispatchEvent } from "./orchestrator";
import type { TrustReport } from "./trustScore";

/** A change that made its route at least five percent slower is withdrawn. */
export const HARMFUL_IMPACT = -0.05;
/** A tenth of the trust score lost since the last run. */
const TRUST_DROP = 0.1;

const withdraw = async (id: string, impact: number): Promise<boolean> => {
  const action = await applyAutoAction({
    agent: "recovery",
    type: AutoActionType.RECOMMENDATION_WITHDRAWN,
    kind: "recommendation",
    id,
    decide: ({ status }) =>
      status === OptimizationStatus.APPLIED ? { state: { status: OptimizationStatus.REJECTED, rollback: true }, evidence: { impact } } : null,
  });
  if (!action) return false;
  await dispatchEvent({ type: "recovery_action", source: "recovery", traceId: id, payload: { action: "withdraw", recommendationId: id } });
  return true;
};

/** Marks the harmful changes, so that the operator undoes them and the optimizer learns. Returns how many. */
export const withdrawHarmful = async (): Promise<number> => {
  const harmful = await agentDb.optimizationLog.findMany({
    where: { status: OptimizationStatus.APPLIED, evaluatedAt: { not: null }, deltaImpact: { lte: HARMFUL_IMPACT } },
    select: { id: true, deltaImpact: true },
    take: 50,
  });
  let withdrawn = 0;
  for (const { id, deltaImpact } of harmful) if (await withdraw(id, deltaImpact)) withdrawn += 1;
  return withdrawn;
};

export const hasTrustDropped = (before: number | null, after: number | null): boolean =>
  before !== null && after !== null && before > 0 && (before - after) / before >= TRUST_DROP;

export const alertOnTrustDrop = async (traceId: string, before: TrustReport | null, after: TrustReport | null): Promise<boolean> => {
  const [trustBefore, trustAfter] = [before?.trustScore ?? null, after?.trustScore ?? null];
  if (trustBefore === null || trustAfter === null || !hasTrustDropped(trustBefore, trustAfter)) return false;
  await dispatchEvent({ type: "recovery_action", source: "recovery", traceId, payload: { action: "alert", trustBefore, trustAfter } });
  await sendOperatorAlert("AI trust score dropped", { before: trustBefore, after: trustAfter });
  return true;
};
