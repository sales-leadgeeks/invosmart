import { randomUUID } from "node:crypto";

import type { AutonomyLoopState } from "@prisma/client";
import { z } from "zod";

import { AuditAction, AuditEntity } from "@/lib/audit/auditLogger";
import { logger } from "@/lib/logger";

import { agentDb } from "./agent-db";
import { completeDecidedExperiments } from "./experiments";
import { isAgentEnabled } from "./flags";
import { runLearningCycle, type LearningResult } from "./learning";
import { dispatchEvent } from "./orchestrator";
import { trustReportSchema } from "./protocol";
import { alertOnTrustDrop } from "./recoveryAgent";
import { getTrustReport, type TrustReport } from "./trustScore";

/**
 * The autonomy loop: measure finished changes, withdraw the harmful ones,
 * complete decided experiments, and watch the trust score. The cron
 * /api/cron/autonomy calls runScheduledTick; everything a run needs to know
 * about the one before is in the AutonomyLoopState row (ADR 016, ADR 018).
 *
 * The row is created paused: a deploy starts nothing until a platform admin
 * resumes the loop.
 */
const STATE_ID = "singleton";

/** Matches the schedule of /api/cron/autonomy in vercel.json. */
export const TICK_PERIOD_MS = 5 * 60_000;
/** Lets a cron call that arrives a little early still count as the next one. */
const EARLY_MS = 30_000;
/** A crashed run blocks the next one for at most this long. */
const LEASE_MS = 4 * 60_000;
const TRUST_HISTORY_DAYS = 30;

const tickResultSchema = z.object({
  evaluated: z.number(),
  withdrawn: z.number(),
  experimentsCompleted: z.number(),
  trustAlert: z.boolean(),
});
export type TickResult = z.output<typeof tickResultSchema>;

export type ScheduledTickResult = { skipped: "disabled" | "paused" | "not_due" | "locked" } | ({ ran: true } & TickResult);

const ensureState = () => agentDb.autonomyLoopState.upsert({ where: { id: STATE_ID }, create: { id: STATE_ID, paused: true }, update: {} });

const parseTrust = (value: unknown): TrustReport | null => trustReportSchema.safeParse(value).data ?? null;

/** An outage at PostHog must not keep the other agents from running. */
const measureChanges = async (now: Date): Promise<LearningResult> => {
  try {
    return await runLearningCycle(now);
  } catch (error) {
    logger.warn("Changes could not be measured in this run", { error });
    return { evaluations: [], withdrawn: 0 };
  }
};

const runAgents = async (previousTrust: TrustReport | null, now: Date): Promise<{ result: TickResult; trust: TrustReport | null }> => {
  const learning = await measureChanges(now);
  const experimentsCompleted = await completeDecidedExperiments(now);
  const trust = await getTrustReport(now);
  const traceId = randomUUID();
  if (trust) await dispatchEvent({ type: "trust_report", source: "governance", traceId, payload: trust });
  const trustAlert = await alertOnTrustDrop(traceId, previousTrust, trust);
  await agentDb.agentEventLog.deleteMany({
    where: { eventType: "trust_report", createdAt: { lt: new Date(now.getTime() - TRUST_HISTORY_DAYS * 86_400_000) } },
  });
  return { result: { evaluated: learning.evaluations.length, withdrawn: learning.withdrawn, experimentsCompleted, trustAlert }, trust };
};

/** The due time and the pause are checked again in the claim: both can change after the row was read. */
const claim = async (now: Date, force: boolean): Promise<boolean> => {
  const { count } = await agentDb.autonomyLoopState.updateMany({
    where: {
      id: STATE_ID,
      paused: false,
      AND: [
        { OR: [{ claimedUntil: null }, { claimedUntil: { lt: now } }] },
        ...(force ? [] : [{ OR: [{ nextRunAt: null }, { nextRunAt: { lte: new Date(now.getTime() + EARLY_MS) } }] }]),
      ],
    },
    data: { claimedUntil: new Date(now.getTime() + LEASE_MS) },
  });
  return count === 1;
};

const releaseClaim = () =>
  agentDb.autonomyLoopState
    .update({ where: { id: STATE_ID }, data: { claimedUntil: null } })
    .catch((error: unknown) => logger.error("Autonomy lease could not be released", { error }));

export const runScheduledTick = async ({ now, force = false }: { now: Date; force?: boolean }): Promise<ScheduledTickResult> => {
  if (!isAgentEnabled("autonomy")) return { skipped: "disabled" };
  const state = await ensureState();
  if (state.paused) return { skipped: "paused" };
  if (!force && state.nextRunAt && state.nextRunAt.getTime() - EARLY_MS > now.getTime()) return { skipped: "not_due" };
  if (!(await claim(now, force))) return { skipped: "locked" };

  try {
    const { result, trust } = await runAgents(parseTrust(state.lastTelemetry), now);
    await agentDb.autonomyLoopState.update({
      where: { id: STATE_ID },
      data: {
        lastRunAt: now,
        nextRunAt: new Date(now.getTime() + TICK_PERIOD_MS),
        lastResult: result,
        ...(trust ? { lastTelemetry: trust } : {}),
        claimedUntil: null,
      },
    });
    return { ran: true, ...result };
  } catch (error) {
    await releaseClaim();
    throw error;
  }
};

export type LoopState = {
  enabled: boolean;
  paused: boolean;
  running: boolean;
  lastRunAt: Date | null;
  nextRunAt: Date | null;
  lastResult: TickResult | null;
};

const toLoopState = (state: AutonomyLoopState | null): LoopState => {
  const enabled = isAgentEnabled("autonomy");
  const paused = state?.paused ?? true;
  return {
    enabled,
    paused,
    running: enabled && !paused,
    lastRunAt: state?.lastRunAt ?? null,
    nextRunAt: enabled && !paused ? (state?.nextRunAt ?? null) : null,
    lastResult: tickResultSchema.safeParse(state?.lastResult).data ?? null,
  };
};

export const getLoopState = async (): Promise<LoopState> => toLoopState(await agentDb.autonomyLoopState.findUnique({ where: { id: STATE_ID } }));

export const setLoopPaused = (paused: boolean, userId: string): Promise<LoopState> =>
  agentDb.$transaction(async (tx) => {
    const previous = await tx.autonomyLoopState.findUnique({ where: { id: STATE_ID }, select: { paused: true } });
    const state = await tx.autonomyLoopState.upsert({ where: { id: STATE_ID }, create: { id: STATE_ID, paused }, update: { paused } });
    if ((previous?.paused ?? true) !== paused) {
      await tx.auditLog.create({
        data: {
          userId,
          action: AuditAction.AI_LOOP_SWITCH,
          entity: AuditEntity.AI_LOOP,
          entityId: STATE_ID,
          details: { previous: { paused: !paused }, next: { paused } },
        },
      });
    }
    return toLoopState(state);
  });
