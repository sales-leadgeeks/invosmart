// ADM: the pages of /app/admin and /devtools as a whole. What each of them does
// is in the other specs of this folder and in specs/devtools.
import { expect, test } from "../../fixtures";
import { wcagProblems } from "../../support/axe";
import { openSettled } from "../../support/ui";

// @covers: /app/admin, /app/admin/audit-logs, /app/admin/auto-actions, /app/admin/experiments, /app/admin/feature-flags, /app/admin/uptime
// @covers: /devtools/perf, /devtools/ai-tuning, /devtools/ai-learning, /devtools/ai-autonomy, /devtools/ai-federation
const PAGES = [
  { tab: "Overview", path: "/app/admin", heading: "Platform administration" },
  { tab: "Audit log", path: "/app/admin/audit-logs", heading: "Audit log" },
  { tab: "Uptime", path: "/app/admin/uptime", heading: "Uptime" },
  { tab: "Performance", path: "/devtools/perf", heading: "Performance" },
  { tab: "Flags", path: "/app/admin/feature-flags", heading: "Feature flags" },
  { tab: "Recommendations", path: "/devtools/ai-tuning", heading: "Recommendations" },
  { tab: "Results", path: "/devtools/ai-learning", heading: "Results" },
  { tab: "Experiments", path: "/app/admin/experiments", heading: "Experiments" },
  { tab: "Actions", path: "/app/admin/auto-actions", heading: "Automated actions" },
  { tab: "Loop", path: "/devtools/ai-autonomy", heading: "Autonomy loop" },
  { tab: "Federation", path: "/devtools/ai-federation", heading: "Federation" },
];

test.describe("operator pages", () => {
  test("ADM-01 the platform administrator reaches every page from the navigation, without errors", async ({ persona, guards }) => {
    test.slow();
    const { page } = await persona("platformAdmin");
    await openSettled(page, "/app/admin");
    const nav = page.getByRole("navigation", { name: "Administration" });
    await expect(nav.getByRole("link")).toHaveText(PAGES.map(({ tab }) => tab));
    for (const { tab, path, heading } of PAGES) {
      await nav.getByRole("link", { name: tab, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === path);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      await expect(nav.getByRole("link", { name: tab, exact: true })).toHaveAttribute("aria-current", "page");
    }
    expect(guards.pageErrors.map((error) => error.message)).toEqual([]);
    expect(guards.cspViolations).toEqual([]);
  });

  test("ADM-02 nobody else sees them: the owner of a workspace lands on the dashboard, a visitor on the sign-in page", async ({ page, browser, baseURL }) => {
    test.slow();
    const visitor = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
    try {
      const anonymous = await visitor.newPage();
      for (const { path } of PAGES) {
        await page.goto(path);
        await expect(page, path).toHaveURL((url) => url.pathname === "/app/dashboard");
        await anonymous.goto(path);
        await expect(anonymous, path).toHaveURL((url) => url.pathname === "/auth/login");
      }
    } finally {
      await visitor.close();
    }
  });

  test("ADM-03 the overview says which agents run and what a missing one needs", async ({ persona }) => {
    const { page } = await persona("platformAdmin");
    await openSettled(page, "/app/admin");
    const agents = page.getByRole("region", { name: "AI agents" });
    const agent = (name: string) => agents.getByRole("row").filter({ hasText: name });
    await expect(agents.getByRole("row")).toHaveCount(7);
    // The default: only what the environment switches on runs.
    await expect(agent("Federation")).toContainText("Off");
    await expect(agents.getByRole("row").nth(1)).toContainText("Optimizer");
    await expect(agents.getByRole("row").nth(1)).toContainText("On");
    await page.getByRole("link", { name: /^Open recommendations/ }).click();
    await expect(page).toHaveURL("/devtools/ai-tuning?status=PENDING");
  });

  for (const { mode, viewport } of [
    { mode: "dark", viewport: { width: 1280, height: 800 } },
    { mode: "light", viewport: { width: 375, height: 740 } },
  ]) {
    test(`ADM-04 no page has WCAG 2.2 AA problems or scrolls sideways (${mode}, ${viewport.width} px)`, async ({ persona }) => {
      test.slow();
      const { page, api, factory } = await persona("platformAdmin");
      const experimentId = await factory.createExperiment([
        { impressions: 40, conversions: 4 },
        { impressions: 40, conversions: 5 },
      ]);
      expect((await api.put("/api/user/theme", { data: { themeMode: mode } })).status()).toBe(200);
      try {
        await page.setViewportSize(viewport);
        for (const path of [...PAGES.map((entry) => entry.path), `/app/admin/experiments/${experimentId}`]) {
          await page.goto(path);
          await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
          await expect(page.getByRole("main").locator("[aria-busy=true]")).toHaveCount(0);
          expect.soft(await wcagProblems(page), path).toEqual([]);
          expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), `${path}: page width`).toBeLessThanOrEqual(viewport.width);
        }
      } finally {
        await api.put("/api/user/theme", { data: { themeMode: "dark" } });
      }
    });
  }
});
