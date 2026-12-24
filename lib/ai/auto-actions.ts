import { AutoActionStatus, ExperimentStatus, OptimizationStatus, type AiAutoAction, type AutoActionType, type Prisma } from "@prisma/client";
import { z } from "zod";

import { AuditAction, AuditEntity } from "@/lib/audit/auditLogger";
import { DomainError, notFoundError } from "@/lib/errors";
import { sendOperatorAlert } from "@/lib/monitoring/operator-alerts";
import { pageInfo, pageWindow } from "@/lib/lists";

import { agentDb, type AgentTx } from "./agent-db";
import type { AgentRole } from "./protocol";

/**
 * The one way an agent changes something by itself. Each kind of target names
 * the fields an action may set; the old and new values are stored with the
 * action and in the audit log, in the same transaction as the change, so an
 * action that is not recorded did not happen and a recorded one can be undone.
 */
const TARGETS = {
  recommendation: {
    state: z.object({ status: z.enum(OptimizationStatus), rollback: z.boolean() }),
    /** Locks the row until the transaction ends and returns its current state. */
    lock: async (tx: AgentTx, id: string) => {
      const { count } = await tx.optimizationLog.updateMany({ where: { id }, data: { updatedAt: new Date() } });
      return count === 0 ? null : tx.optimizationLog.findUnique({ where: { id }, select: { status: true, rollback: true } });
    },
    write: (tx: AgentTx, id: string, state: unknown) =>
      tx.optimizationLog.update({ where: { id }, data: TARGETS.recommendation.state.parse(state) }),
  },
  experiment: {
    state: z.object({ status: z.enum(ExperimentStatus), winnerVariantId: z.number().int().nullable(), endAt: z.iso.datetime().nullable() }),
    lock: async (tx: AgentTx, id: string) => {
      const { count } = await tx.contentExperiment.updateMany({ where: { id: Number(id) }, data: { updatedAt: new Date() } });
      if (count === 0) return null;
      const row = await tx.contentExperiment.findUnique({ where: { id: Number(id) }, select: { status: true, winnerVariantId: true, endAt: true } });
      return row && { ...row, endAt: row.endAt?.toISOString() ?? null };
    },
    write: (tx: AgentTx, id: string, state: unknown) =>
      tx.contentExperiment.update({ where: { id: Number(id) }, data: TARGETS.experiment.state.parse(state) }),
  },
};

type TargetKind = keyof typeof TARGETS;
export type TargetState<Kind extends TargetKind> = z.output<(typeof TARGETS)[Kind]["state"]>;

export const targetOf = (kind: TargetKind, id: string | number) => `${kind}:${id}`;

const parseTarget = (target: string): { kind: TargetKind; id: string } => {
  const [kind, id] = [target.slice(0, target.indexOf(":")), target.slice(target.indexOf(":") + 1)];
  return { kind: kind as TargetKind, id };
};

const sameState = (left: unknown, right: unknown): boolean => {
  const [a, b] = [left, right] as Array<Record<string, unknown>>;
  return Object.keys({ ...a, ...b }).every((key) => a[key] === b[key]);
};

type Decision<Kind extends TargetKind> = {
  state: TargetState<Kind>;
  /** The numbers the decision rests on. */
  evidence: Record<string, number>;
  links?: Pick<Prisma.AiAutoActionUncheckedCreateInput, "contentId" | "experimentId" | "variantId">;
};

type AutoActionInput<Kind extends TargetKind> = {
  agent: AgentRole;
  type: AutoActionType;
  kind: Kind;
  id: string | number;
  /** Runs while the record is locked. Null when there is nothing to do any more. */
  decide: (current: TargetState<Kind>, tx: AgentTx) => Promise<Decision<Kind> | null> | Decision<Kind> | null;
};

/** Returns null when nothing had to be done: overlapping runs find the change already made. */
export const applyAutoAction = async <Kind extends TargetKind>(input: AutoActionInput<Kind>): Promise<AiAutoAction | null> => {
  const { agent, type, kind, decide } = input;
  const id = String(input.id);
  const target = targetOf(kind, id);
  const action = await agentDb.$transaction(async (tx) => {
    const current = (await TARGETS[kind].lock(tx, id)) as TargetState<Kind> | null;
    if (!current) return null;
    // An operator who reverted an action decided the matter for this record.
    if (await tx.aiAutoAction.findFirst({ where: { target, status: AutoActionStatus.reverted }, select: { id: true } })) return null;
    const decision = await decide(current, tx);
    if (!decision || sameState(current, decision.state)) return null;
    const { state: next, evidence, links } = decision;
    await TARGETS[kind].write(tx, id, next);
    const created = await tx.aiAutoAction.create({
      data: { agent, actionType: type, target, evidence, previousState: current, newState: next, ...links },
    });
    await tx.auditLog.create({
      data: {
        action: AuditAction.AI_AUTO_ACTION,
        entity: AuditEntity.AI_AUTO_ACTION,
        entityId: String(created.id),
        details: { agent, type, target, evidence, previous: current, next },
      },
    });
    return created;
  });
  if (action) await sendOperatorAlert(`${agent} agent: ${type}`, { target, ...(action.evidence as Record<string, number>) });
  return action;
};

type StatusChange = { status: "applied" | "reverted"; userId: string; reason?: string };

/** Puts the previous state back, or the new one again. Doing it twice changes nothing. */
export const setAutoActionStatus = async (actionId: number, { status, userId, reason }: StatusChange): Promise<AiAutoAction> => {
  const { action, changed } = await agentDb.$transaction(async (tx) => {
    const { count } = await tx.aiAutoAction.updateMany({ where: { id: actionId }, data: { updatedAt: new Date() } });
    if (count === 0) throw notFoundError("Automated action");
    const row = await tx.aiAutoAction.findUniqueOrThrow({ where: { id: actionId } });
    if (!row.target || !row.previousState || !row.newState) {
      throw new DomainError("AUTO_ACTION_NOT_REVERSIBLE", "This action was recorded without a previous state", 409);
    }
    if (row.status === status) return { action: row, changed: false };

    const { kind, id } = parseTarget(row.target);
    const [from, into] = status === "reverted" ? [row.newState, row.previousState] : [row.previousState, row.newState];
    const current = await TARGETS[kind].lock(tx, id);
    if (!current || !sameState(current, from)) {
      throw new DomainError("AUTO_ACTION_CONFLICT", "The record changed after this action", 409);
    }
    await TARGETS[kind].write(tx, id, into);
    const updated = await tx.aiAutoAction.update({
      where: { id: actionId },
      data: { status, statusChangedBy: userId, statusChangedAt: new Date(), statusChangeReason: reason ?? null },
    });
    await tx.auditLog.create({
      data: {
        userId,
        action: status === "reverted" ? AuditAction.AI_AUTO_REVERT : AuditAction.AI_AUTO_REAPPLY,
        entity: AuditEntity.AI_AUTO_ACTION,
        entityId: String(actionId),
        details: { type: row.actionType, target: row.target, reason: reason ?? null, previous: from, next: into },
      },
    });
    return { action: updated, changed: true };
  });
  if (changed) await sendOperatorAlert(`Automated action ${actionId} was ${status}`, { target: action.target, reason });
  return action;
};

export const countAutoActionsSince = (type: AutoActionType, since: Date, tx: AgentTx = agentDb) =>
  tx.aiAutoAction.count({ where: { actionType: type, createdAt: { gte: since } } });

const withVariant = { variant: { select: { variantKey: true } } } satisfies Prisma.AiAutoActionInclude;

export type AutoActionRow = Prisma.AiAutoActionGetPayload<{ include: typeof withVariant }>;

type AutoActionQuery = { status?: AutoActionStatus; page: number; pageSize: number };

export const listAutoActions = async (query: AutoActionQuery) => {
  const where = { status: query.status };
  const [actions, total] = await Promise.all([
    agentDb.aiAutoAction.findMany({ where, include: withVariant, orderBy: { id: "desc" }, ...pageWindow(query) }),
    agentDb.aiAutoAction.count({ where }),
  ]);
  return { actions: actions as AutoActionRow[], pagination: pageInfo(query, total) };
};
