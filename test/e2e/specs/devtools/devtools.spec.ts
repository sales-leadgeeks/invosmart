// F18 DevTools: DEV-01..04. PostHog and the model are the provider stub
// (support/provider-stub/posthog.mjs, fixtures/optimizer.json). Access is
// checked in specs/admin/admin-home.spec.ts and by SEC-12, the loop by OPT-02.
import { expect, test } from "../../fixtures";
import { openSettled } from "../../support/ui";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

test.describe("recommendations", () => {
  test(
    "DEV-01 slow pages get suggestions that a person explains, does or dismisses, and exports",
    {
      annotation: covers(
        "/devtools/ai-tuning",
        "/api/devtools/recommendations",
        "/api/devtools/recommendations/[id]",
        "/api/devtools/recommendations/export",
        "/api/ai/explain",
      ),
    },
    async ({ persona }) => {
      const { page, api } = await persona("platformAdmin");
      await openSettled(page, "/devtools/ai-tuning?status=PENDING");
      // Left open by an earlier attempt; a page with an open suggestion gets no second one.
      const dismiss = page.getByRole("button", { name: "Dismiss", exact: true });
      for (let open = await dismiss.count(); open > 0; open -= 1) {
        await dismiss.first().click();
        await expect(dismiss).toHaveCount(open - 1);
      }

      await page.getByRole("button", { name: "Look for slow pages" }).click();
      await expect(page.getByText("New recommendations: 2")).toBeVisible();
      const suggestion = (route: string) => page.getByRole("main").getByRole("listitem").filter({ has: page.getByRole("heading", { name: route, exact: true }) });
      const invoice = suggestion("/app/invoices/[id]");
      await expect(invoice).toContainText("Render the payment history after the invoice itself.");
      await expect(invoice).toContainText("Customers work with their money on this page.");
      await expect(suggestion("/not-measured"), "a page that is not in the data").toHaveCount(0);

      await invoice.getByRole("button", { name: "Explain" }).click();
      await expect(invoice).toContainText("p95 LCP 3.1s; INP 240ms");
      await invoice.getByRole("button", { name: "Mark as done" }).click();
      await expect(invoice, "no longer open").toHaveCount(0);
      await suggestion("/help").getByRole("button", { name: "Dismiss" }).click();
      await expect(dismiss).toHaveCount(0);

      await openSettled(page, "/devtools/ai-tuning?q=payment+history");
      await expect(invoice.first()).toContainText("Done");
      await expect(invoice.first()).toContainText("Measured after one day");
      const href = await page.getByRole("link", { name: "CSV" }).getAttribute("href");
      const csv = await (await api.get(href!)).text();
      expect(csv).toContain("Render the payment history after the invoice itself.");
      expect(csv, "the filters of the page apply").not.toContain("/help");
    },
  );

  test(
    "DEV-02 a change that made its page slower is measured and withdrawn",
    { annotation: covers("/devtools/ai-learning", "/api/devtools/learning", "/app/admin/auto-actions") },
    async ({ persona }) => {
      const { page } = await persona("platformAdmin");
      await openSettled(page, "/devtools/ai-learning");
      await page.getByRole("button", { name: "Measure now" }).click();
      // The loop may have measured it already (OPT-02); the result stays.
      await expect(page.getByText(/^Changes measured: \d+\./)).toBeVisible();
      await expect(page.getByRole("row").filter({ hasText: "/help" })).toContainText("27.5% slower");
      await openSettled(page, "/app/admin/auto-actions");
      await expect(page.getByRole("row").filter({ hasText: "Change withdrawn" })).toContainText("The page became 27.5% slower");
      await page.getByRole("link", { name: "Recommendation" }).first().click();
      await expect(page.getByText("Withdrawn because the page became slower. Undo the change in the code.")).toBeVisible();
    },
  );
});

test("DEV-03 page speed comes from PostHog, and an outage shows an error instead of numbers", { annotation: covers("/devtools/perf") }, async ({ persona, stub }) => {
  const { page } = await persona("platformAdmin");
  await openSettled(page, "/devtools/perf");
  const pages = page.getByRole("region", { name: "Pages" });
  await expect(pages.getByRole("row").filter({ hasText: "/app/invoices/[id]" })).toContainText("4,350 ms");
  await page.getByRole("link", { name: "Reaction to input (INP)" }).click();
  await expect(pages.getByRole("row").filter({ hasText: "/app/invoices/[id]" })).toContainText("310 ms");
  await page.getByRole("link", { name: "7 days" }).click();
  await expect(page).toHaveURL("/devtools/perf?metric=inp&range=7d");
  await expect(page.getByRole("link", { name: "7 days" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("region", { name: "Slowest API routes" })).toContainText("GET /api/invoices/[id]/pdf");
  const [query] = await stub.requests("/posthog/api/projects/");
  expect(query.json).toMatchObject({ query: { kind: "HogQLQuery" } });

  await stub.force({ target: "/posthog/", status: 500, count: 3 });
  await page.reload();
  await expect(page.getByRole("alert").filter({ hasText: "PostHog did not answer. Try again in a moment." })).toBeVisible();
  await expect(pages).toHaveCount(0);
});

test(
  "DEV-04 federation is off by default: the page says so and peers are refused",
  { annotation: covers("/devtools/ai-federation", "/api/federation/status", "/api/federation/events") },
  async ({ persona, api }) => {
    const { page } = await persona("platformAdmin");
    await openSettled(page, "/devtools/ai-federation");
    await expect(page.getByText("This agent is off")).toBeVisible();
    await expect(page.getByText(/ENABLE_AI_FEDERATION/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Share the report" })).toHaveCount(0);
    expect((await api.get("/api/federation/status")).status()).toBe(503);
    expect((await api.post("/api/federation/events", { data: {} })).status()).toBe(503);
  },
);
