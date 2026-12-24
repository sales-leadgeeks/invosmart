// OPER-INT-*: the operator APIs are for platform administrators only, whatever
// role someone has in a workspace, and refuse input that does not fit.
// @covers: /api/opt/experiments, /api/opt/experiments/[id]/variants, /api/opt/experiments/[id]/winner, /api/opt/variants/[id]/results, /api/opt/auto-actions/[id] (route handlers called in-process; scripts/e2e-coverage-check.mjs)
// @covers: /api/devtools/autonomy, /api/devtools/learning, /api/devtools/recommendations, /api/devtools/recommendations/[id], /api/devtools/recommendations/export, /api/ai/explain
// @covers: /api/admin/feature-flags, /api/admin/feature-flags/[id], /api/admin/uptime, /api/federation/status
import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as listFlags, POST as createFlag } from "@/app/api/admin/feature-flags/route";
import { DELETE as deleteFlag, PATCH as updateFlag } from "@/app/api/admin/feature-flags/[id]/route";
import { POST as checkUptime } from "@/app/api/admin/uptime/route";
import { POST as explain } from "@/app/api/ai/explain/route";
import { POST as autonomy } from "@/app/api/devtools/autonomy/route";
import { POST as measure } from "@/app/api/devtools/learning/route";
import { POST as collect } from "@/app/api/devtools/recommendations/route";
import { PATCH as decide } from "@/app/api/devtools/recommendations/[id]/route";
import { GET as exportRecommendations } from "@/app/api/devtools/recommendations/export/route";
import { POST as shareReport } from "@/app/api/federation/status/route";
import { PATCH as setAction } from "@/app/api/opt/auto-actions/[id]/route";
import { POST as startExperiment } from "@/app/api/opt/experiments/route";
import { POST as addVariant } from "@/app/api/opt/experiments/[id]/variants/route";
import { POST as chooseWinner } from "@/app/api/opt/experiments/[id]/winner/route";
import { POST as recordResults } from "@/app/api/opt/variants/[id]/results/route";
import { withdrawHarmful } from "@/lib/ai/recoveryAgent";
import { clearRateLimiters } from "@/lib/rate-limit";

import { clearAgentData, createExperiment, createRecommendation } from "./harness/agents";
import { createUser, createUserWithWorkspace, db, request, resetStub, routeParams, signInAs, signOut, uid, type TestUser } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

type Handler = (request: NextRequest, context: { params: Promise<never> }) => Promise<Response>;

const call = (handler: unknown, body?: unknown, params: Record<string, string> = {}, method = "POST") =>
  (handler as Handler)(request("/api/test", { method, body }), routeParams(params) as { params: Promise<never> });
const codeOf = async (response: Response) => [response.status, (await response.json()).code];

let admin: TestUser;

beforeEach(async () => {
  clearRateLimiters();
  await Promise.all([clearAgentData(), resetStub()]);
  admin = await createUser();
  vi.stubEnv("ADMIN_USER_IDS", admin.id);
  signInAs(admin);
});

afterEach(() => vi.unstubAllEnvs());

describe("OPER-INT-01 access", () => {
  const setup = async () => {
    const experiment = await createExperiment([{ impressions: 10, conversions: 1 }]);
    const recommendation = await createRecommendation({ status: "APPLIED", appliedHoursAgo: 48, impact: -0.5 });
    const open = await createRecommendation();
    await withdrawHarmful();
    const action = await db.aiAutoAction.findFirstOrThrow();
    const flag = await db.featureFlag.create({ data: { key: `flag_${uid()}`, name: "Flag", enabled: false } });
    const variant = String(experiment.variants[0].id);
    const id = String(experiment.id);
    const attempts: Array<[string, () => Promise<Response>]> = [
      ["start experiment", () => call(startExperiment, { contentId: 1, axis: "HOOK", content: { hook: "Free text" } })],
      ["add variant", () => call(addVariant, { content: { hook: "Free text" } }, { id })],
      ["record results", () => call(recordResults, { impressions: 1, clicks: 0, conversions: 0, dwellMs: 0 }, { id: variant })],
      ["choose winner", () => call(chooseWinner, { variantId: Number(variant) }, { id })],
      ["revert action", () => call(setAction, { status: "reverted" }, { id: String(action.id) }, "PATCH")],
      ["resume loop", () => call(autonomy, { action: "resume" })],
      ["measure", () => call(measure)],
      ["collect", () => call(collect)],
      ["decide", () => call(decide, { status: "APPLIED" }, { id: open.id }, "PATCH")],
      ["export", () => call(exportRecommendations, undefined, {}, "GET")],
      ["explain", () => call(explain, { recommendationId: open.id })],
      ["list flags", () => call(listFlags, undefined, {}, "GET")],
      ["create flag", () => call(createFlag, { key: `other_${uid()}`, name: "Other", enabled: true })],
      ["update flag", () => call(updateFlag, { enabled: true }, { id: flag.id }, "PATCH")],
      ["delete flag", () => call(deleteFlag, undefined, { id: flag.id }, "DELETE")],
      ["check uptime", () => call(checkUptime)],
      ["share report", () => call(shareReport)],
    ];
    const state = async () =>
      JSON.stringify([
        await db.contentExperiment.findMany({ include: { variants: { include: { metrics: true } } } }),
        await db.optimizationLog.findMany({ include: { explanations: true } }),
        await db.aiAutoAction.findMany(),
        await db.autonomyLoopState.findMany(),
        await db.featureFlag.findMany(),
        await db.uptimeCheck.count(),
      ]);
    return { attempts, state, recommendation };
  };

  it("refuses anonymous callers and the owners of two workspaces, and changes nothing", async () => {
    const { attempts, state } = await setup();
    const before = await state();
    signOut();
    for (const [name, attempt] of attempts) expect(await codeOf(await attempt()), `anonymous: ${name}`).toEqual([401, "UNAUTHORIZED"]);
    for (const { user } of [await createUserWithWorkspace(), await createUserWithWorkspace()]) {
      signInAs(user);
      for (const [name, attempt] of attempts) expect(await codeOf(await attempt()), `owner: ${name}`).toEqual([403, "FORBIDDEN"]);
    }
    expect(await state()).toBe(before);
  });

  it("lets a platform administrator in, without any workspace role", async () => {
    const { attempts } = await setup();
    const refused = new Map<string, number>();
    for (const [name, attempt] of attempts) {
      const { status } = await attempt();
      if (status >= 400) refused.set(name, status);
    }
    // Federation is off in this environment.
    expect([...refused]).toEqual([["share report", 503]]);
  });

  it("limits how often the model is asked", async () => {
    vi.stubEnv("ENABLE_AI_OPTIMIZER", "false");
    const statuses: number[] = [];
    for (let index = 0; index < 11; index += 1) statuses.push((await call(collect)).status);
    expect(statuses).toEqual([...Array<number>(10).fill(503), 429]);
  });
});

describe("OPER-INT-02 experiments", () => {
  const start = async (axis = "HOOK", content: object = { hook: "Get paid sooner" }) => {
    const response = await call(startExperiment, { contentId: 7, axis, content });
    expect(response.status).toBe(201);
    return (await response.json()).data as { id: number; variants: Array<{ id: number; content: object; explanation: string | null; results: object }> };
  };

  it("start with today's version, get variants from a person or the model, and add up results", async () => {
    const { id, variants } = await start();
    expect(variants).toMatchObject([{ key: "baseline", content: { hook: "Get paid sooner" } }]);
    await call(addVariant, { content: { hook: "Invoices in a minute" } }, { id: String(id) });
    const written = (await (await call(addVariant, {}, { id: String(id) })).json()).data;
    expect(written.variants[1]).toMatchObject({ key: "variant-1", content: { hook: "Invoices in a minute" }, explanation: null });
    expect(written.variants[2]).toMatchObject({ key: "variant-2", content: { hook: "Send your next invoice in a minute" }, explanation: expect.any(String) });

    const report = (impressions: number, clicks: number) => call(recordResults, { impressions, clicks, conversions: 1, dwellMs: 500 }, { id: String(variants[0].id) });
    await Promise.all([report(100, 10), report(50, 5)]);
    const { data } = await (await report(1, 1)).json();
    expect(data.variants[0].results).toEqual({ impressions: 151, clicks: 16, conversions: 3, dwellMs: 1_500 });
  });

  it("take the winner from the same experiment, record who chose it, and are closed afterwards", async () => {
    const [first, second] = [await start(), await start()];
    const foreign = second.variants[0].id;
    expect(await codeOf(await call(chooseWinner, { variantId: foreign }, { id: String(first.id) }))).toEqual([404, "VARIANT_NOT_FOUND"]);
    const winner = first.variants[0].id;
    expect((await call(chooseWinner, { variantId: winner }, { id: String(first.id) })).status).toBe(200);
    expect(await db.contentExperiment.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({ status: "completed", winnerVariantId: winner });
    expect(await db.auditLog.findFirst({ where: { action: "EXPERIMENT_WINNER", entityId: String(first.id) } })).toMatchObject({
      userId: admin.id,
      details: { previous: { status: "running", winnerVariantId: null }, next: { status: "completed", winnerVariantId: winner } },
    });
    expect(await codeOf(await call(addVariant, { content: { hook: "Late" } }, { id: String(first.id) }))).toEqual([409, "EXPERIMENT_COMPLETED"]);
    expect(await codeOf(await call(recordResults, { impressions: 1, clicks: 0, conversions: 0, dwellMs: 0 }, { id: String(winner) }))).toEqual([409, "EXPERIMENT_COMPLETED"]);
  });

  it("refuse content that does not fit, impossible results and unknown ids", async () => {
    const { id, variants } = await start("SCHEDULE", { schedule: { day: "monday", hour: 9 } });
    const experiment = { id: String(id) };
    expect((await call(startExperiment, { contentId: 7, axis: "HOOK", content: { cta: "Buy" } })).status).toBe(400);
    expect((await call(startExperiment, { contentId: 0, axis: "HOOK", content: { hook: "x" } })).status).toBe(400);
    expect((await call(addVariant, { content: { schedule: { day: "someday", hour: 9 } } }, experiment)).status).toBe(400);
    expect(await codeOf(await call(addVariant, {}, experiment))).toEqual([400, "VARIANT_CONTENT_REQUIRED"]);
    expect((await call(recordResults, { impressions: 1, clicks: 2, conversions: 0, dwellMs: 0 }, { id: String(variants[0].id) })).status).toBe(400);
    for (const unknown of ["0", "-1", "1e3", "999999999", "abc"]) {
      expect((await call(addVariant, { content: { hook: "x" } }, { id: unknown })).status, unknown).toBe(404);
    }
  });
});

describe("OPER-INT-03 recommendations", () => {
  it("are checked against policy before they are marked as done", async () => {
    const { id } = await createRecommendation({ route: "/auth/login", policyStatus: "BLOCKED" });
    expect(await codeOf(await call(decide, { status: "APPLIED" }, { id }, "PATCH"))).toEqual([409, "RECOMMENDATION_BLOCKED"]);
    expect(await db.optimizationLog.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "PENDING", appliedAt: null, actor: "system" });
    expect(await db.auditLog.count({ where: { entityId: id } })).toBe(0);
    expect((await call(decide, { status: "PENDING" }, { id }, "PATCH")).status).toBe(400);
    expect((await call(decide, { status: "REJECTED" }, { id }, "PATCH")).status).toBe(200);
  });

  it("are explained by the model or not at all", async () => {
    const { id } = await createRecommendation();
    const response = await call(explain, { recommendationId: id });
    expect(response.status).toBe(201);
    expect(await db.explanationLog.findFirstOrThrow({ where: { recommendationId: id } })).toMatchObject({ actor: admin.id, confidence: 0.82 });
    vi.stubEnv("OPENAI_API_KEY", "");
    expect(await codeOf(await call(explain, { recommendationId: id }))).toEqual([503, "AI_NOT_CONFIGURED"]);
    expect(await db.explanationLog.count()).toBe(1);
    expect(await codeOf(await call(explain, { recommendationId: "missing" }))).toEqual([404, "RECOMMENDATION_NOT_FOUND"]);
  });

  it("are exported with the filters of the page and without running formulas", async () => {
    await createRecommendation({ route: "/wanted" });
    await db.optimizationLog.create({ data: { route: "/other", change: "Other", impact: "x" } });
    await db.optimizationLog.create({ data: { route: "/wanted/2", change: "=HYPERLINK(1)", impact: "x" } });
    const response = await exportRecommendations(request("/api/devtools/recommendations/export?format=csv&q=/wanted&status=PENDING"), routeParams({}));
    const text = await response.text();
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(text).toContain("/wanted");
    expect(text).toContain("'=HYPERLINK(1)");
    expect(text).not.toContain("/other");
  });
});

describe("OPER-INT-04 feature flags", () => {
  it("are created once per key, changed and deleted, with the old value in the audit log", async () => {
    const key = `flag_${uid()}`;
    const created = await call(createFlag, { key, name: "New editor", enabled: false, targetTenants: ["ws1"] });
    expect(created.status).toBe(201);
    const { id } = (await created.json()).data;
    const taken = await call(createFlag, { key, name: "Again", enabled: true });
    expect(taken.status).toBe(409);
    expect(await taken.json()).toMatchObject({ code: "FLAG_KEY_TAKEN", field: "key" });

    expect((await call(updateFlag, { enabled: true }, { id }, "PATCH")).status).toBe(200);
    expect(await db.featureFlag.findUniqueOrThrow({ where: { id } })).toMatchObject({ enabled: true, name: "New editor", targetTenants: ["ws1"] });
    expect((await call(deleteFlag, undefined, { id }, "DELETE")).status).toBe(204);
    expect((await call(deleteFlag, undefined, { id }, "DELETE")).status).toBe(404);

    const audit = await db.auditLog.findMany({ where: { entity: "FeatureFlag", entityId: id }, orderBy: { createdAt: "asc" } });
    expect(audit.map(({ action, userId }) => [action, userId])).toEqual([
      ["FEATURE_FLAG_SAVE", admin.id],
      ["FEATURE_FLAG_SAVE", admin.id],
      ["FEATURE_FLAG_DELETE", admin.id],
    ]);
    expect(audit[1].details).toMatchObject({ previous: { enabled: false }, next: { enabled: true } });
  });

  it.each([{ key: "Not Valid" }, { name: "" }, { enabled: "yes" }, { targetTenants: "ws1" }, { surprise: true }])("refuse %j", async (change) => {
    expect((await call(createFlag, { key: `flag_${uid()}`, name: "Flag", enabled: true, ...change })).status).toBe(400);
  });
});

describe("OPER-INT-05 the loop and the uptime check", () => {
  it("runs on request only while it is resumed", async () => {
    expect(await codeOf(await call(autonomy, { action: "run" }))).toEqual([409, "LOOP_PAUSED"]);
    expect((await (await call(autonomy, { action: "resume" })).json()).data).toMatchObject({ enabled: true, paused: false, running: true });
    expect((await (await call(autonomy, { action: "run" })).json()).data).toMatchObject({ ran: true });
    await call(autonomy, { action: "pause" });
    await call(autonomy, { action: "pause" });
    expect((await call(autonomy, { action: "stop" })).status).toBe(400);
    const switches = await db.auditLog.findMany({ where: { entity: "AutonomyLoop", userId: admin.id }, orderBy: { createdAt: "asc" } });
    expect(switches.map(({ details }) => details)).toEqual([
      { previous: { paused: true }, next: { paused: false } },
      { previous: { paused: false }, next: { paused: true } },
    ]);
  });

  it("checks the configured addresses, not ones from the request", async () => {
    const response = await call(checkUptime, { endpoints: ["http://169.254.169.254/latest"], url: "http://169.254.169.254/" });
    expect((await response.json()).data).toEqual({ checked: 1, down: 0 });
    expect(await db.uptimeCheck.count({ where: { url: { contains: "169.254" } } })).toBe(0);
  });
});
