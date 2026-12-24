// AUTO-INT-01: /api/cron/autonomy needs the cron bearer (401 without it).
// AUTO-INT-02: a fresh AutonomyLoopState row is created paused and the cron skips.
// AUTO-INT-03: once resumed, the first call runs and stores when the next one is
// due; an immediate second call is not due, and ?force=1 runs again.
// AUTO-INT-04: the claim rechecks paused and the due time in SQL, so a row that
// was paused (or already advanced) after it was read is not run.
// AUTO-INT-05: a run that fails gives its claim back.
// @covers: /api/cron/autonomy (route handler called in-process; scripts/e2e-coverage-check.mjs)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as autonomyCron } from "@/app/api/cron/autonomy/route";
import { agentDb } from "@/lib/ai/agent-db";
import { E2E_SECRETS } from "../../e2e/playwright.env";

import { clearAgentData, createRecommendation } from "./harness/agents";
import { db, request } from "./harness/fixtures";

const MIN = 60_000;

const call = async (query = "", auth = true) =>
  autonomyCron(request(`/api/cron/autonomy${query}`, { headers: auth ? { authorization: `Bearer ${E2E_SECRETS.CRON_SECRET}` } : {} }));
const answer = async (query?: string) => (await call(query)).json();

const resumed = (data: { nextRunAt?: Date; claimedUntil?: Date } = {}) => db.autonomyLoopState.create({ data: { id: "singleton", paused: false, ...data } });
const state = () => db.autonomyLoopState.findUniqueOrThrow({ where: { id: "singleton" } });
const runs = () => db.agentEventLog.count({ where: { eventType: "trust_report" } });

beforeEach(async () => {
  await clearAgentData();
  // Something decided, so that every run leaves a trust report behind.
  await createRecommendation({ status: "APPLIED" });
});

afterEach(() => vi.restoreAllMocks());

describe("/api/cron/autonomy", () => {
  it("AUTO-INT-01 answers 401 without the cron bearer", async () => {
    expect((await call("", false)).status).toBe(401);
    expect(await db.autonomyLoopState.count()).toBe(0);
  });

  it("AUTO-INT-02 creates the state row paused and skips", async () => {
    expect(await answer()).toEqual({ skipped: "paused" });
    expect(await answer("?force=1")).toEqual({ skipped: "paused" });
    expect((await state()).paused).toBe(true);
    expect(await runs()).toBe(0);
  });

  it("AUTO-INT-03 runs once resumed, stores what the next run needs, then waits until it is due", async () => {
    await resumed();
    const before = Date.now();
    expect(await answer()).toEqual({ ran: true, evaluated: 0, withdrawn: 0, experimentsCompleted: 0, trustAlert: false });

    const row = await state();
    expect(row.nextRunAt!.getTime()).toBeGreaterThanOrEqual(before + 5 * MIN);
    expect(row).toMatchObject({ lastRunAt: expect.any(Date), claimedUntil: null, lastTelemetry: { trustScore: 100, recommendations: 1 }, lastResult: { evaluated: 0 } });

    expect(await answer()).toEqual({ skipped: "not_due" });
    expect(await runs()).toBe(1);
    expect(await answer("?force=1")).toMatchObject({ ran: true });
    expect(await runs()).toBe(2);
  });

  it("AUTO-INT-04 the claim does not run a row that was paused, advanced or claimed after it was read", async () => {
    // The first read returns a copy that still looks resumed and due.
    const stale = { id: "singleton", paused: false, nextRunAt: null, lastTelemetry: null };
    const delegate = agentDb.autonomyLoopState;
    const original = delegate.upsert;
    delegate.upsert = (async () => stale) as unknown as typeof delegate.upsert;
    try {
      await db.autonomyLoopState.create({ data: { id: "singleton", paused: true } });
      expect(await answer()).toEqual({ skipped: "locked" });
      await db.autonomyLoopState.update({ where: { id: "singleton" }, data: { paused: false, nextRunAt: new Date(Date.now() + 10 * MIN) } });
      expect(await answer()).toEqual({ skipped: "locked" });
      await db.autonomyLoopState.update({ where: { id: "singleton" }, data: { nextRunAt: null, claimedUntil: new Date(Date.now() + MIN) } });
      expect(await answer("?force=1")).toEqual({ skipped: "locked" });
    } finally {
      delegate.upsert = original;
    }
    expect(await runs()).toBe(0);
  });

  it("AUTO-INT-05 a failed run gives its claim back, and an abandoned one expires", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await resumed({ claimedUntil: new Date(Date.now() - 1) });
    const delegate = agentDb.optimizationLog;
    const original = delegate.groupBy;
    delegate.groupBy = (async () => {
      throw new Error("database gone");
    }) as unknown as typeof delegate.groupBy;
    try {
      expect((await call()).status).toBe(500);
    } finally {
      delegate.groupBy = original;
    }
    expect(await state()).toMatchObject({ claimedUntil: null, lastRunAt: null });
    expect(await answer()).toMatchObject({ ran: true });
  });
});
