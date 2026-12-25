// @vitest-environment jsdom
// PAGE-INT-20..: the buttons and forms of the platform administrator's pages,
// from the click to the database.
import "./mocks";

import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { withdrawHarmful } from "@/lib/ai/recoveryAgent";
import { clearRateLimiters } from "@/lib/rate-limit";

import { clearAgentData, createExperiment, createRecommendation } from "../db/harness/agents";
import { createUserWithWorkspace, db, resetStub, signInAs, uid, waitFor, type TestUser } from "../db/harness/fixtures";
import { openPage, person, router, serveRequests } from "./harness";

const { press, fill, tick, sees } = person;
let admin: TestUser;

beforeEach(async () => {
  clearRateLimiters();
  vi.clearAllMocks();
  await Promise.all([clearAgentData(), resetStub()]);
  serveRequests();
  admin = (await createUserWithWorkspace()).user;
  vi.stubEnv("ADMIN_USER_IDS", admin.id);
  signInAs(admin);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Opens a page in place of the one before, as after a reload. */
const visit = async (path: string) => {
  cleanup();
  clearRateLimiters();
  return openPage(path);
};

describe("PAGE-INT-20 recommendations and results", () => {
  const read = (route: string) => db.optimizationLog.findFirstOrThrow({ where: { route }, include: { explanations: true } });

  it("are collected, explained and decided", async () => {
    await visit("/devtools/ai-tuning");
    await press("Look for slow pages");
    await sees("New recommendations: 2");
    await visit("/devtools/ai-tuning?q=invoices");
    await press("Explain");
    await sees("Explanation added");
    expect((await read("/app/invoices/[id]")).explanations).toHaveLength(1);
    await visit("/devtools/ai-tuning?q=invoices");
    await press("Mark as done");
    await sees("Marked as done");
    expect(await read("/app/invoices/[id]")).toMatchObject({ status: "APPLIED", actor: admin.id });
    await visit("/devtools/ai-tuning?q=help");
    await press("Dismiss");
    await sees("Recommendation dismissed");
    expect(await read("/help")).toMatchObject({ status: "REJECTED", actor: admin.id });
  });

  it("tell the operator when someone else was faster", async () => {
    const { id } = await createRecommendation({ route: "/raced" });
    await visit("/devtools/ai-tuning");
    await db.optimizationLog.update({ where: { id }, data: { status: "REJECTED" } });
    await press("Mark as done");
    await sees("Someone already decided on this recommendation. Reload the page.");
  });

  it("measure a finished change and withdraw it when it did harm", async () => {
    await createRecommendation({ route: "/help", status: "APPLIED", appliedHoursAgo: 48 });
    await visit("/devtools/ai-learning");
    await press("Measure now");
    await sees("Changes measured: 1. Withdrawn: 1.");
    await visit("/devtools/ai-learning");
    await sees("27.5% slower");
  });
});

describe("PAGE-INT-21 the loop and its actions", () => {
  it("is resumed, run and paused", async () => {
    const { id } = await createExperiment([{ impressions: 1_000, conversions: 50 }, { impressions: 1_000, conversions: 150 }]);
    await visit("/devtools/ai-autonomy");
    await press("Resume");
    await sees("Loop resumed");
    await visit("/devtools/ai-autonomy");
    await press("Run now");
    await sees("Run finished");
    expect(await db.contentExperiment.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "completed" });
    await visit("/devtools/ai-autonomy");
    await press("Pause");
    await sees("Loop paused");
    expect(await db.autonomyLoopState.findFirstOrThrow()).toMatchObject({ paused: true });
  });

  it("can be reverted and applied again, but not over a later change", async () => {
    const { id } = await createRecommendation({ status: "APPLIED", appliedHoursAgo: 48, impact: -0.2 });
    const read = () => db.optimizationLog.findUniqueOrThrow({ where: { id } });
    await withdrawHarmful();
    await visit("/app/admin/auto-actions");
    await press("Revert");
    fill("Reason", "The page is fine");
    await press("Revert");
    await sees("Action reverted");
    expect(await read()).toMatchObject({ status: "APPLIED", rollback: false });
    await visit("/app/admin/auto-actions");
    await sees("The page is fine");
    await press("Apply again");
    await press("Apply again");
    await sees("Action applied again");
    expect(await read()).toMatchObject({ status: "REJECTED", rollback: true });

    await db.optimizationLog.update({ where: { id }, data: { status: "PENDING" } });
    await visit("/app/admin/auto-actions");
    await press("Revert");
    await press("Revert");
    await sees("The record was changed after this action. Change it on its own page instead.");
  });
});

describe("PAGE-INT-22 an experiment", () => {
  it("is started, gets variants and results, and a winner", async () => {
    await visit("/app/admin/experiments");
    await press("New experiment");
    fill("Content number", "12");
    fill("Text", "Get paid sooner");
    await press("Start experiment");
    await sees("Experiment started");
    const { id } = await db.contentExperiment.findFirstOrThrow();
    const path = `/app/admin/experiments/${id}`;
    expect(router.push).toHaveBeenCalledWith(path);

    await visit(path);
    await press("Add variant");
    fill("Text", "Invoices in a minute");
    await press("Add variant");
    await sees("Variant added");
    await visit(path);
    await press("Write with AI");
    await waitFor(async () => (await db.contentVariant.count({ where: { experimentId: id } })) === 3);

    await visit(path);
    await press("Enter results: Variant 1");
    fill("Views", "10");
    fill("Clicks", "20");
    await press("Save results");
    await sees("Clicks and conversions cannot be more than views");
    fill("Clicks", "5");
    await press("Save results");
    await sees("Results saved");
    await visit(path);
    await press("Choose as winner: Variant 1");
    await press("Choose as winner");
    await sees("Winner chosen");
    const winner = await db.contentVariant.findFirstOrThrow({ where: { experimentId: id, variantKey: "variant-1" }, include: { metrics: true } });
    expect(winner.metrics).toMatchObject([{ impressions: 10, clicks: 5 }]);
    expect(await db.contentExperiment.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "completed", winnerVariantId: winner.id });
  });

  it("can compare publishing times", async () => {
    await visit("/app/admin/experiments");
    await press("New experiment");
    fill("Content number", "13");
    fill("Compares", "SCHEDULE");
    fill("Day", "friday");
    fill("Hour", "18");
    await press("Start experiment");
    await sees("Experiment started");
    expect(await db.contentVariant.findFirstOrThrow()).toMatchObject({ payload: { schedule: { day: "friday", hour: 18 } } });
  });
});

describe("PAGE-INT-23 feature flags, uptime and federation", () => {
  it("creates, changes and deletes a flag", async () => {
    const key = `flag_${uid()}`;
    const read = () => db.featureFlag.findUnique({ where: { key } });
    const create = async () => {
      await visit("/app/admin/feature-flags");
      await press("New flag");
      fill("Key", key);
      fill("Name", "New editor");
      fill("Workspace IDs", "one\ntwo, one");
      await press("Save flag");
    };
    await create();
    await sees("Flag saved");
    expect(await read()).toMatchObject({ enabled: false, targetTenants: ["one", "two"], targetUsers: [] });
    await create();
    await sees("A flag with this key already exists.");

    await visit("/app/admin/feature-flags");
    await press("Edit New editor");
    tick("On for everyone");
    fill("Description", "For everyone");
    await press("Save flag");
    await waitFor(async () => (await read())?.enabled);
    await visit("/app/admin/feature-flags");
    await press("Switch off: New editor");
    await waitFor(async () => (await read())?.enabled === false);
    await visit("/app/admin/feature-flags");
    await press("Delete New editor");
    await press("Delete flag");
    await sees("Flag deleted");
    expect(await read()).toBeNull();
  });

  it("checks the addresses and shares the report with peers", async () => {
    await visit("/app/admin/uptime");
    await press("Check now");
    await sees(/^Checked: \d+\. Down: \d+\.$/);

    for (const [name, value] of Object.entries({ ENABLE_AI_FEDERATION: "true", FEDERATION_TOKEN_SECRET: "bearer", FEDERATION_HMAC_SECRET: "signing-key", FEDERATION_ENDPOINTS: "http://127.0.0.1:9" })) vi.stubEnv(name, value);
    await visit("/devtools/ai-federation");
    await press("Share the report");
    await sees("There is no trust score to share yet.");
    await createRecommendation({ status: "APPLIED", appliedHoursAgo: 1 });
    await visit("/devtools/ai-federation");
    await press("Share the report");
    await sees("Peers reached: 0 of 1");
  });
});
