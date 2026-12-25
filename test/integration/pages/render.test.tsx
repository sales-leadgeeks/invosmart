// @vitest-environment jsdom
// PAGE-INT-01: every page renders for a workspace full of data, an empty one
// and a member who may only read, in both languages.
import "./mocks";

import { cleanup } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { setAutoActionStatus } from "@/lib/ai/auto-actions";
import { explainRecommendation } from "@/lib/ai/explain";
import { runScheduledTick, setLoopPaused } from "@/lib/ai/loop";
import { collectRecommendations } from "@/lib/ai/optimizer";
import { createFlag } from "@/lib/feature-flags";
import { shareReport } from "@/lib/federation/sync";
import { runUptimeChecks } from "@/lib/monitoring/uptime";
import { clearRateLimiters } from "@/lib/rate-limit";
import { seedDemo } from "@/prisma/demo";

import { clearAgentData, createExperiment, createRecommendation } from "../db/harness/agents";
import { createMember, createUserWithWorkspace, db, signInAs, uid, type TestUser } from "../db/harness/fixtures";
import { expectTranslated, openPage, serveRequests } from "./harness";

let owner: TestUser, viewer: TestUser, stranger: TestUser, workspaceId: string;
let ids: Record<"invoice" | "draft" | "client" | "quote" | "recurring" | "template" | "expense", string>;

beforeAll(async () => {
  const email = `pages+${uid()}@example.com`;
  await seedDemo(db, { email, password: "demo-invosmart" });
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  owner = user;
  const organizationId = (workspaceId = user.activeOrganizationId!);
  viewer = await createMember(organizationId, "VIEWER");
  stranger = (await createUserWithWorkspace()).user;
  const scope = { where: { organizationId }, select: { id: true } };
  ids = {
    invoice: (await db.invoice.findFirstOrThrow({ where: { organizationId, status: "PAID", payments: { some: { receipts: { some: {} } } } }, select: { id: true } })).id,
    draft: (await db.invoice.findFirstOrThrow({ where: { organizationId, status: "DRAFT" }, select: { id: true } })).id,
    client: (await db.client.findFirstOrThrow(scope)).id,
    // An accepted one cannot be edited, and without a status the database may return any of them.
    quote: (await db.quote.findFirstOrThrow({ where: { organizationId, status: "DRAFT" }, select: { id: true } })).id,
    recurring: (await db.recurringInvoice.findFirstOrThrow(scope)).id,
    template: (await db.invoiceTemplate.findFirstOrThrow(scope)).id,
    expense: (await db.expense.findFirstOrThrow(scope)).id,
  };
}, 60_000);

beforeEach(() => {
  clearRateLimiters();
  serveRequests();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const OPEN = ["/app/dashboard", "/app/invoices", "/app/invoices?status=OVERDUE&q=kopi&sort=total&dir=asc", "/app/invoices/recurring", "/app/invoices/templates", "/app/clients", "/app/quotes", "/app/expenses", "/app/expenses/categories", "/app/receipts", "/app/reminders", "/app/reports", "/app/reports?report=revenue", "/app/reports?report=tax", "/app/reports?report=cash-flow", "/app/reports?report=profit", "/app/insight", "/app/assistant", "/app/notifications", "/app/workspaces", "/app/profile", "/app/help", "/app/settings/workspace", "/app/settings/branding", "/app/settings/language", "/app/settings/theme"];
const FORMS = ["/app/invoices/new", "/app/invoices/import", "/app/invoices/recurring/new", "/app/invoices/templates/new", "/app/clients/new", "/app/clients/import", "/app/quotes/new", "/app/expenses/new", "/app/receipts/scan", "/app/ai-invoice", "/app/settings/api", "/app/settings/webhooks"];
const records = () => [`/app/invoices/${ids.invoice}`, `/app/clients/${ids.client}`, `/app/quotes/${ids.quote}`, `/app/invoices/recurring/${ids.recurring}`, `/app/workspaces/${workspaceId}`];
const editors = () => [`/app/invoices/${ids.draft}/edit`, `/app/clients/${ids.client}/edit`, `/app/quotes/${ids.quote}/edit`, `/app/invoices/recurring/${ids.recurring}/edit`, `/app/invoices/templates/${ids.template}`, `/app/expenses/${ids.expense}/edit`];

const check = async (path: string, locale: "en" | "id" = "en") => {
  const { container } = await openPage(path, { locale });
  expect(container.querySelector("h1")?.textContent, path).toBeTruthy();
  expectTranslated(container, path);
  cleanup();
  clearRateLimiters();
  return container;
};
const digestOf = async (path: string) => {
  try {
    await openPage(path);
    return "rendered";
  } catch (error) {
    return String((error as { digest?: string }).digest ?? error);
  }
};

describe("PAGE-INT-01 every page of a workspace with a year of data", () => {
  it.each(["en", "id"] as const)("renders for the owner (%s)", async (locale) => {
    signInAs(owner);
    for (const path of [...OPEN, ...FORMS, ...records(), ...editors()]) await check(path, locale);
  }, 90_000);

  it("renders for someone who may only read, without the forms", async () => {
    signInAs(viewer);
    for (const path of [...OPEN, ...records()]) await check(path);
  }, 60_000);

  it("renders when there is nothing yet", async () => {
    signInAs(stranger);
    for (const path of [...OPEN, ...FORMS]) await check(path);
  }, 60_000);

  it("does not show another workspace's records", async () => {
    signInAs(stranger);
    for (const path of [...records(), ...editors()]) expect(await digestOf(path), path).toMatch(/404|NEXT_REDIRECT/);
  }, 60_000);

  it("sends a visitor to the sign-in page", async () => {
    signInAs(null);
    for (const path of [...OPEN, ...FORMS, ...records()]) expect(await digestOf(path), path).toContain("/auth/login");
  }, 60_000);
});

describe("PAGE-INT-01 the pages of the platform administrator", () => {
  const PAGES = ["/app/admin", "/app/admin/audit-logs", "/app/admin/uptime", "/app/admin/feature-flags", "/app/admin/experiments", "/app/admin/auto-actions", "/devtools/perf", "/devtools/ai-tuning", "/devtools/ai-learning", "/devtools/ai-autonomy", "/devtools/ai-federation"];
  let admin: TestUser, experimentIds: number[];

  beforeAll(async () => {
    admin = (await createUserWithWorkspace()).user;
  });
  beforeEach(() => {
    vi.stubEnv("ADMIN_USER_IDS", admin.id);
    signInAs(admin);
  });
  afterEach(() => vi.unstubAllEnvs());

  const switchFederationOn = () => {
    vi.stubEnv("ENABLE_AI_FEDERATION", "true");
    vi.stubEnv("FEDERATION_TOKEN_SECRET", "bearer");
    vi.stubEnv("FEDERATION_HMAC_SECRET", "signing-key");
    vi.stubEnv("FEDERATION_TENANT_ID", "here");
    vi.stubEnv("FEDERATION_ENDPOINTS", "http://127.0.0.1:9");
  };

  const fill = async () => {
    await clearAgentData();
    switchFederationOn();
    await createRecommendation({ route: "/help", status: "APPLIED", appliedHoursAgo: 48 });
    await createRecommendation({ route: "/faster", status: "APPLIED", appliedHoursAgo: 48, impact: 0.1 });
    await createRecommendation({ route: "/api/blocked", policyStatus: "BLOCKED" });
    const [suggested] = await collectRecommendations(admin.id);
    await explainRecommendation(suggested.id, admin.id, "en");
    const decided = await createExperiment([{ impressions: 1_000, conversions: 50 }, { impressions: 1_000, conversions: 150 }]);
    const running = await createExperiment([{ impressions: 10, conversions: 1 }]);
    experimentIds = [decided.id, running.id];
    await setLoopPaused(false, admin.id);
    await runScheduledTick({ now: new Date(), force: true });
    await setAutoActionStatus((await db.aiAutoAction.findFirstOrThrow()).id, { status: "reverted", userId: admin.id, reason: "Checked by hand" });
    await db.aiAutoAction.create({ data: { actionType: "SCHEDULE_UPDATE", status: "applied", reason: "From an earlier version" } });
    await createFlag({ key: `render_${uid()}`, name: "Render", enabled: false, targetTenants: [workspaceId], targetUsers: [] }, admin.id);
    await runUptimeChecks();
    await shareReport();
  };

  it("render with data, for every filter", async () => {
    await fill();
    const filtered = ["/app/admin/audit-logs?q=AI_&record=AiAutoAction&from=2020-01-01&to=2999-12-31", "/app/admin/audit-logs?q=nothing-matches", "/app/admin/auto-actions?status=reverted", "/app/admin/auto-actions?status=failed", "/devtools/perf?range=7d&metric=inp", "/devtools/ai-tuning?status=PENDING&policy=REVIEW", "/devtools/ai-tuning?q=nothing-matches"];
    for (const locale of ["en", "id"] as const) {
      for (const path of [...PAGES, ...filtered, ...experimentIds.map((id) => `/app/admin/experiments/${id}`)]) {
        switchFederationOn();
        await check(path, locale);
      }
    }
    expect(await digestOf("/app/admin/experiments/999999999")).toContain("404");
  }, 90_000);

  it("render when nothing is set up and nothing has happened", async () => {
    await clearAgentData();
    await db.uptimeCheck.deleteMany();
    await db.featureFlag.deleteMany();
    for (const name of ["ENABLE_AI_OPTIMIZER", "ENABLE_AI_LEARNING", "ENABLE_AI_AUTONOMY", "POSTHOG_API_KEY", "OPENAI_API_KEY"]) vi.stubEnv(name, "");
    for (const path of PAGES) await check(path);
    vi.stubEnv("ENABLE_AI_OPTIMIZER", "true");
    vi.stubEnv("ENABLE_AI_LEARNING", "true");
    vi.stubEnv("ENABLE_AI_FEDERATION", "true");
    for (const path of PAGES) await check(path, "id");
  }, 60_000);

  it("are closed to the owner of a workspace and to a visitor", async () => {
    const paths = [...PAGES, "/app/admin/experiments/1"];
    signInAs(owner);
    for (const path of paths) expect(await digestOf(path), path).toMatch(/^NEXT_REDIRECT;[a-z]+;\/app;/);
    signInAs(null);
    for (const path of paths) expect(await digestOf(path), path).toContain("/auth/login");
  });
});
