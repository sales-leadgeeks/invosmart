// AGENT-INT-1x: what the agents change by themselves, how it is recorded and reverted,
// that it survives a restart and overlapping runs, and that no customer record changes.
import { Prisma } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyAutoAction, setAutoActionStatus } from "@/lib/ai/auto-actions";
import { completeDecidedExperiments } from "@/lib/ai/experiments";
import { runLearningCycle } from "@/lib/ai/learning";
import { getLoopState, runScheduledTick, setLoopPaused } from "@/lib/ai/loop";
import { listEvents } from "@/lib/ai/orchestrator";
import { collectRecommendations, decideRecommendation } from "@/lib/ai/optimizer";
import { withdrawHarmful } from "@/lib/ai/recoveryAgent";
import { getTrustReport } from "@/lib/ai/trustScore";

import { AGENT_TABLES, clearAgentData, createExperiment, createRecommendation } from "./harness/agents";
import { createInvoice, createUser, createUserWithWorkspace, db, stubUrl } from "./harness/fixtures";

const recommendation = (id: string) => db.optimizationLog.findUniqueOrThrow({ where: { id } });
const experiment = (id: number) => db.contentExperiment.findUniqueOrThrow({ where: { id } });
const actionsOf = (target: string) => db.aiAutoAction.findMany({ where: { target }, orderBy: { id: "asc" } });
const auditOf = (actionId: number) =>
  db.auditLog.findMany({ where: { entity: "AiAutoAction", entityId: String(actionId) }, orderBy: { createdAt: "asc" } });

const DECIDED = [
  { impressions: 1_000, conversions: 50 },
  { impressions: 1_000, conversions: 120 },
];

const stubFixture = (body: object) => fetch(`${stubUrl()}/__fixtures`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

beforeEach(clearAgentData);
afterEach(async () => {
  vi.unstubAllEnvs();
  await fetch(`${stubUrl()}/__fixtures`, { method: "DELETE" });
});

describe("AGENT-INT-10 an automated action", () => {
  it("is stored with what it replaced and why, in the action and in the audit log", async () => {
    const { id } = await createRecommendation({ status: "APPLIED", appliedHoursAgo: 48, impact: -0.2 });
    expect(await withdrawHarmful()).toBe(1);

    expect(await recommendation(id)).toMatchObject({ status: "REJECTED", rollback: true });
    const [action] = await actionsOf(`recommendation:${id}`);
    const states = { previousState: { status: "APPLIED", rollback: false }, newState: { status: "REJECTED", rollback: true } };
    expect(action).toMatchObject({ agent: "recovery", actionType: "RECOMMENDATION_WITHDRAWN", status: "applied", evidence: { impact: -0.2 }, ...states });
    expect(await auditOf(action.id)).toMatchObject([
      { action: "AI_AUTO_ACTION", userId: null, details: { agent: "recovery", evidence: { impact: -0.2 }, previous: states.previousState, next: states.newState } },
    ]);
  });

  it("is reverted to the exact earlier state, once, and can be applied again", async () => {
    const operator = await createUser();
    const { id } = await createRecommendation({ status: "APPLIED", appliedHoursAgo: 48, impact: -0.2 });
    const before = await recommendation(id);
    await withdrawHarmful();
    const [{ id: actionId }] = await actionsOf(`recommendation:${id}`);

    const revert = () => setAutoActionStatus(actionId, { status: "reverted", userId: operator.id, reason: "The page is fine" });
    await revert();
    expect(await recommendation(id)).toEqual({ ...before, updatedAt: expect.any(Date) });
    const again = await revert();
    expect(again).toMatchObject({ status: "reverted", statusChangedBy: operator.id, statusChangeReason: "The page is fine" });
    expect((await auditOf(actionId)).map(({ action, userId }) => [action, userId])).toEqual([
      ["AI_AUTO_ACTION", null],
      ["AI_AUTO_REVERT", operator.id],
    ]);

    // The operator decided: the agent does not do it again.
    expect(await withdrawHarmful()).toBe(0);
    expect(await recommendation(id)).toMatchObject({ status: "APPLIED", rollback: false });

    await setAutoActionStatus(actionId, { status: "applied", userId: operator.id });
    expect(await recommendation(id)).toMatchObject({ status: "REJECTED", rollback: true });
    expect((await auditOf(actionId)).at(-1)).toMatchObject({ action: "AI_AUTO_REAPPLY", details: { next: { status: "REJECTED", rollback: true } } });
  });

  it("restores an experiment with its missing winner and end", async () => {
    const operator = await createUser();
    const { id } = await createExperiment(DECIDED);
    expect(await completeDecidedExperiments()).toBe(1);
    expect(await experiment(id)).toMatchObject({ status: "completed", winnerVariantId: expect.any(Number), endAt: expect.any(Date) });
    const [{ id: actionId }] = await actionsOf(`experiment:${id}`);
    await setAutoActionStatus(actionId, { status: "reverted", userId: operator.id });
    expect(await experiment(id)).toMatchObject({ status: "running", winnerVariantId: null, endAt: null });
    expect(await completeDecidedExperiments()).toBe(0);
  });

  it("is not reverted over a later change, nor when it never recorded a state", async () => {
    const { id } = await createRecommendation({ status: "APPLIED", appliedHoursAgo: 48, impact: -0.2 });
    await withdrawHarmful();
    const [action] = await actionsOf(`recommendation:${id}`);
    await db.optimizationLog.update({ where: { id }, data: { rollback: false } });
    await expect(setAutoActionStatus(action.id, { status: "reverted", userId: "operator" })).rejects.toMatchObject({ code: "AUTO_ACTION_CONFLICT", status: 409 });
    expect(await db.aiAutoAction.findUniqueOrThrow({ where: { id: action.id } })).toMatchObject({ status: "applied", statusChangedAt: null });

    const old = await db.aiAutoAction.create({ data: { actionType: "SCHEDULE_UPDATE", reason: "Auto schedule" } });
    await expect(setAutoActionStatus(old.id, { status: "reverted", userId: "operator" })).rejects.toMatchObject({ code: "AUTO_ACTION_NOT_REVERSIBLE" });
    await expect(setAutoActionStatus(999_999, { status: "reverted", userId: "operator" })).rejects.toMatchObject({ status: 404 });
  });

  it("leaves nothing behind when it cannot be recorded", async () => {
    const { id } = await createRecommendation({ status: "APPLIED" });
    const failing = applyAutoAction({
      agent: "recovery",
      type: "NOT_A_TYPE" as never,
      kind: "recommendation",
      id,
      decide: () => ({ state: { status: "REJECTED", rollback: true }, evidence: {} }),
    });
    await expect(failing).rejects.toThrow();
    expect(await recommendation(id)).toMatchObject({ status: "APPLIED", rollback: false });
  });

  it("happens once when two runs overlap", async () => {
    const { id } = await createRecommendation({ status: "APPLIED", appliedHoursAgo: 48, impact: -0.2 });
    const { id: experimentId } = await createExperiment(DECIDED);
    const counts = await Promise.all([withdrawHarmful(), withdrawHarmful(), completeDecidedExperiments(), completeDecidedExperiments()]);
    expect(counts[0] + counts[1]).toBe(1);
    expect(counts[2] + counts[3]).toBe(1);
    expect(await actionsOf(`recommendation:${id}`)).toHaveLength(1);
    expect(await actionsOf(`experiment:${experimentId}`)).toHaveLength(1);
  });
});

describe("AGENT-INT-11 the optimizer", () => {
  it("suggests changes for measured routes only, once per route, and lets policy mark them", async () => {
    const created = await collectRecommendations("operator");
    expect(created.map(({ route, policyStatus, status }) => [route, policyStatus, status])).toEqual([
      ["/help", "ALLOWED", "PENDING"],
      ["/app/invoices/[id]", "REVIEW", "PENDING"],
    ]);
    expect(await collectRecommendations("operator")).toEqual([]);
    const events = await listEvents({ types: ["recommendation", "policy_update"] });
    expect(events).toHaveLength(4);
    expect(new Set(events.map(({ traceId }) => traceId))).toEqual(new Set(created.map(({ id }) => id)));
  });

  it("stores nothing when it is off, not configured, or the model fails", async () => {
    await stubFixture({ target: "/openai", status: 500, count: 1 });
    await expect(collectRecommendations("operator")).rejects.toMatchObject({ code: "AI_UNAVAILABLE" });
    vi.stubEnv("OPENAI_API_KEY", "");
    await expect(collectRecommendations("operator")).rejects.toMatchObject({ code: "AI_NOT_CONFIGURED" });
    vi.stubEnv("POSTHOG_API_KEY", "");
    await expect(collectRecommendations("operator")).rejects.toMatchObject({ code: "PERFORMANCE_NOT_CONFIGURED" });
    vi.stubEnv("ENABLE_AI_OPTIMIZER", undefined);
    await expect(collectRecommendations("operator")).rejects.toMatchObject({ code: "AGENT_DISABLED" });
    expect(await db.optimizationLog.count()).toBe(0);
  });

  it("checks policy before a suggestion is marked as done, and decides each one once", async () => {
    const operator = await createUser();
    const blocked = await createRecommendation({ route: "/auth/login", policyStatus: "BLOCKED" });
    await expect(decideRecommendation(blocked.id, "APPLIED", operator.id)).rejects.toMatchObject({ code: "RECOMMENDATION_BLOCKED" });
    expect(await recommendation(blocked.id)).toEqual({ ...blocked, updatedAt: expect.any(Date) });

    const open = await createRecommendation();
    await decideRecommendation(open.id, "APPLIED", operator.id);
    expect(await recommendation(open.id)).toMatchObject({ status: "APPLIED", actor: operator.id, appliedAt: expect.any(Date) });
    await expect(decideRecommendation(open.id, "REJECTED", operator.id)).rejects.toMatchObject({ code: "RECOMMENDATION_DECIDED" });
    await expect(decideRecommendation("missing", "REJECTED", operator.id)).rejects.toMatchObject({ status: 404 });
    expect(await db.auditLog.count({ where: { entity: "OptimizationLog", entityId: open.id, userId: operator.id } })).toBe(1);
  });

  it("completes at most the allowed number of experiments a day", async () => {
    vi.stubEnv("AI_SA_MAX_AUTOPUBLISH_PER_DAY", "1");
    await createExperiment(DECIDED);
    await createExperiment(DECIDED);
    await createExperiment([DECIDED[0], DECIDED[0]]);
    expect(await completeDecidedExperiments()).toBe(1);
    expect(await completeDecidedExperiments()).toBe(0);
    const tomorrow = new Date(Date.now() + 86_400_000);
    expect(await completeDecidedExperiments(tomorrow)).toBe(1);
    expect(await completeDecidedExperiments(new Date(tomorrow.getTime() + 86_400_000))).toBe(0);
  });
});

describe("AGENT-INT-12 learning", () => {
  it("measures each finished change once, and has the harmful one withdrawn", async () => {
    const faster = await createRecommendation({ route: "/pricing", status: "APPLIED", appliedHoursAgo: 48 });
    const slower = await createRecommendation({ route: "/help", status: "APPLIED", appliedHoursAgo: 48 });
    const fresh = await createRecommendation({ route: "/fresh", status: "APPLIED", appliedHoursAgo: 2 });

    const { evaluations, withdrawn } = await runLearningCycle();
    expect(evaluations.map(({ route, impact }) => [route, impact])).toEqual(expect.arrayContaining([["/pricing", 0.225], ["/help", -0.275]]));
    expect(withdrawn).toBe(1);
    expect(await recommendation(faster.id)).toMatchObject({ status: "APPLIED", deltaImpact: 0.225, evaluatedAt: expect.any(Date) });
    expect(await recommendation(slower.id)).toMatchObject({ status: "REJECTED", rollback: true });
    expect(await recommendation(fresh.id)).toMatchObject({ evaluatedAt: null });

    expect(await runLearningCycle()).toEqual({ evaluations: [], withdrawn: 0 });
  });

  it("does nothing while it is off or has nothing to measure with", async () => {
    const { id } = await createRecommendation({ status: "APPLIED", appliedHoursAgo: 48 });
    vi.stubEnv("POSTHOG_PROJECT_ID", "");
    expect(await runLearningCycle()).toEqual({ evaluations: [], withdrawn: 0 });
    vi.unstubAllEnvs();
    vi.stubEnv("ENABLE_AI_LEARNING", "false");
    expect(await runLearningCycle()).toEqual({ evaluations: [], withdrawn: 0 });
    expect(await recommendation(id)).toMatchObject({ evaluatedAt: null });
  });
});

describe("AGENT-INT-13 the autonomy loop", () => {
  it("keeps the trust score and its result in the database, so a new process carries on", async () => {
    await setLoopPaused(false, (await createUser()).id);
    for (let index = 0; index < 4; index += 1) await createRecommendation({ status: "APPLIED" });
    expect(await runScheduledTick({ now: new Date() })).toMatchObject({ ran: true, trustAlert: false });
    expect(await getTrustReport()).toMatchObject({ trustScore: 100, recommendations: 4 });

    // Half of the changes turn out badly before the next run, which happens in another process.
    await db.optimizationLog.updateMany({ where: { id: { in: (await db.optimizationLog.findMany({ take: 2 })).map(({ id }) => id) } }, data: { status: "REJECTED", rollback: true } });
    vi.resetModules();
    const restarted = await import("@/lib/ai/loop");
    expect(await restarted.runScheduledTick({ now: new Date(), force: true })).toMatchObject({ ran: true, trustAlert: true });
    expect(await restarted.getLoopState()).toMatchObject({ running: true, lastResult: { trustAlert: true } });

    const [alert] = await listEvents({ types: ["recovery_action"] });
    expect(alert.payload).toEqual({ action: "alert", trustBefore: 100, trustAfter: 60 });
    expect((await listEvents({ types: ["trust_report"] })).map((event) => event.type === "trust_report" && event.payload.trustScore)).toEqual([60, 100]);
  });

  it("still completes experiments when PostHog does not answer", async () => {
    await setLoopPaused(false, (await createUser()).id);
    await createRecommendation({ status: "APPLIED", appliedHoursAgo: 48 });
    await createExperiment(DECIDED);
    await stubFixture({ target: "/posthog", status: 503, count: 5 });
    expect(await runScheduledTick({ now: new Date() })).toMatchObject({ ran: true, evaluated: 0, experimentsCompleted: 1 });
  });

  it("runs once when two crons arrive together", async () => {
    await setLoopPaused(false, (await createUser()).id);
    await createExperiment(DECIDED);
    const now = new Date();
    const results = await Promise.all([runScheduledTick({ now }), runScheduledTick({ now })]);
    expect(results.filter((result) => "ran" in result)).toHaveLength(1);
    expect(await db.aiAutoAction.count()).toBe(1);
  });

  it("claims nothing without data and does nothing by default", async () => {
    expect(await getTrustReport()).toBeNull();
    for (const name of ["ENABLE_AI_OPTIMIZER", "ENABLE_AI_LEARNING", "ENABLE_AI_AUTONOMY"]) vi.stubEnv(name, undefined);
    await createRecommendation({ status: "APPLIED", appliedHoursAgo: 48 });
    await createExperiment(DECIDED);
    expect(await runScheduledTick({ now: new Date(), force: true })).toEqual({ skipped: "disabled" });
    expect(await completeDecidedExperiments()).toBe(0);
    expect(await getLoopState()).toMatchObject({ enabled: false, running: false, lastRunAt: null, lastResult: null });
    expect(await db.aiAutoAction.count()).toBe(0);
    expect(await db.agentEventLog.count()).toBe(0);
  });
});

describe("AGENT-INT-14 customer records", () => {
  /** Every table that does not belong to the agents, apart from the audit log that they append to. */
  const snapshot = async () => {
    const tables = Prisma.dmmf.datamodel.models.map(({ name }) => name).filter((name) => name !== "AuditLog" && !AGENT_TABLES.includes(name));
    const rows: Record<string, string> = {};
    for (const table of tables) {
      const delegate = (db as unknown as Record<string, { findMany: () => Promise<unknown[]> }>)[table.charAt(0).toLowerCase() + table.slice(1)];
      rows[table] = JSON.stringify(await delegate.findMany(), (_key, value) => (typeof value === "bigint" ? String(value) : value));
    }
    return rows;
  };

  it("are the same after every agent has acted and every action was reverted and applied again", async () => {
    const { user, organization } = await createUserWithWorkspace();
    await createInvoice({ userId: user.id, organizationId: organization.id, status: "PAID" });
    await createInvoice({ userId: user.id, organizationId: organization.id, status: "OVERDUE" });
    const before = await snapshot();
    expect(before.Payment).toContain("150000");
    expect(Object.keys(before)).toEqual(expect.arrayContaining(["Invoice", "CreditNote", "Quote", "Expense", "Client", "TaxRate", "NumberSequence"]));

    await collectRecommendations(user.id);
    await createRecommendation({ route: "/help", status: "APPLIED", appliedHoursAgo: 48 });
    await createExperiment(DECIDED);
    await setLoopPaused(false, user.id);
    expect(await runScheduledTick({ now: new Date() })).toMatchObject({ ran: true, evaluated: 1, withdrawn: 1, experimentsCompleted: 1 });
    for (const { id } of await db.aiAutoAction.findMany()) {
      await setAutoActionStatus(id, { status: "reverted", userId: user.id });
      await setAutoActionStatus(id, { status: "applied", userId: user.id });
    }

    expect(await snapshot()).toEqual(before);
  });
});
