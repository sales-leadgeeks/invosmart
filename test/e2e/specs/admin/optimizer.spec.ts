// F17 Experiments and automated actions: OPT-01, OPT-02. The rules behind them
// (limits, overlapping runs, conflicts) are in test/integration/db/agents.test.ts
// and operator-routes.test.ts.
import { expect, test } from "../../fixtures";
import { E2E_SECRETS } from "../../playwright.env";
import { openSettled } from "../../support/ui";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

test.describe("experiments", () => {
  test(
    "OPT-01 a platform administrator compares versions of a text, enters results and chooses the winner",
    {
      annotation: covers(
        "/app/admin/experiments",
        "/app/admin/experiments/[id]",
        "/api/opt/experiments",
        "/api/opt/experiments/[id]/variants",
        "/api/opt/experiments/[id]/winner",
        "/api/opt/variants/[id]/results",
      ),
    },
    async ({ persona }) => {
      const { page } = await persona("platformAdmin");
      await openSettled(page, "/app/admin/experiments");
      await page.getByRole("button", { name: "New experiment" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Content number").fill("77");
      await dialog.getByLabel("Text").fill("Get paid sooner");
      await dialog.getByRole("button", { name: "Start experiment" }).click();
      await expect(page).toHaveURL(/\/app\/admin\/experiments\/\d+$/);

      await page.getByRole("button", { name: "Add variant" }).click();
      await dialog.getByLabel("Text").fill("Invoices in a minute");
      await dialog.getByRole("button", { name: "Add variant" }).click();
      await page.getByRole("button", { name: "Write with AI" }).click();
      const variants = page.getByRole("region", { name: "Variants" });
      const variant = (name: string) => variants.getByRole("row").filter({ hasText: name });
      await expect(variant("Variant 1")).toContainText("Invoices in a minute");
      await expect(variant("Variant 2")).toContainText("Send your next invoice in a minute");
      await expect(variant("Variant 2")).toContainText("Written by AI: It names the result instead of the feature.");

      const enterResults = async (name: string, views: string, conversions: string) => {
        await page.getByRole("button", { name: `Enter results: ${name}` }).click();
        await dialog.getByLabel("Views").fill(views);
        await dialog.getByLabel("Conversions").fill(conversions);
        await dialog.getByRole("button", { name: "Save results" }).click();
      };
      await enterResults("Variant 1", "100", "200");
      await expect(dialog.getByText("Clicks and conversions cannot be more than views")).toBeVisible();
      await dialog.getByLabel("Conversions").fill("20");
      await dialog.getByRole("button", { name: "Save results" }).click();
      await expect(dialog).toBeHidden();
      await expect(variant("Variant 1")).toContainText("20%");
      await enterResults("Variant 1", "100", "10");
      await expect(variant("Variant 1"), "results are added up").toContainText("15%");

      await page.getByRole("button", { name: "Choose as winner: Variant 1" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Choose as winner" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Completed");
      await expect(variant("Variant 1")).toContainText("Winner");
      await expect(page.getByRole("button", { name: /^Enter results/ })).toHaveCount(0);

      const id = new URL(page.url()).pathname.split("/").at(-1)!;
      await openSettled(page, "/app/admin/experiments");
      await expect(page.getByRole("row").filter({ hasText: `Experiment ${id}` })).toContainText("Invoices in a minute");
    },
  );
});

test.describe("automated actions", () => {
  const AUTONOMY = "/api/devtools/autonomy";
  const CRON = { headers: { authorization: `Bearer ${E2E_SECRETS.CRON_SECRET}` } };

  test(
    "OPT-02 the loop completes a decided experiment, an administrator reverts it, and the loop does not do it again",
    {
      annotation: covers("/devtools/ai-autonomy", AUTONOMY, "/api/cron/autonomy", "/app/admin/auto-actions", "/api/opt/auto-actions/[id]", "/app/admin/experiments/[id]"),
    },
    async ({ persona, api }) => {
      test.slow();
      const admin = await persona("platformAdmin");
      const { page } = admin;
      await admin.api.post(AUTONOMY, { data: { action: "pause" } });
      const id = await admin.factory.createExperiment([
        { impressions: 1_000, conversions: 50 },
        { impressions: 1_000, conversions: 150 },
      ]);
      expect((await api.get("/api/cron/autonomy")).status(), "cron without bearer").toBe(401);
      expect(await (await api.get("/api/cron/autonomy?force=1", CRON)).json()).toMatchObject({ skipped: "paused" });

      try {
        await openSettled(page, "/devtools/ai-autonomy");
        await page.getByRole("button", { name: "Resume" }).click();
        await page.getByRole("button", { name: "Run now" }).click();
        await expect(page.getByText(/Experiments completed: 1\./)).toBeVisible();

        await openSettled(page, "/app/admin/auto-actions");
        const action = page.getByRole("row").filter({ hasText: `Experiment ${id}` });
        await expect(action).toContainText("Experiment completed");
        await expect(action).toContainText("> 99.9% likely to be the best variant");
        await expect(action).toContainText("Running, no winner");
        await expect(action).toContainText("Completed, winner: Variant 1");
        await action.getByRole("button", { name: "Revert" }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel("Reason").fill("One day is too short");
        await dialog.getByRole("button", { name: "Revert" }).click();
        await expect(action.getByRole("button", { name: "Apply again" })).toBeVisible();
        await expect(action).toContainText("Reverted");
        await expect(action).toContainText("One day is too short");

        const status = page.getByRole("heading", { level: 1, name: `Experiment ${id}` });
        await openSettled(page, `/app/admin/experiments/${id}`);
        await expect(status).toContainText("Running");
        expect(await (await api.get("/api/cron/autonomy?force=1", CRON)).json()).toMatchObject({ ran: true, experimentsCompleted: 0 });
        await page.reload();
        await expect(status).toContainText("Running");

        await openSettled(page, `/app/admin/audit-logs?q=AI_AUTO`);
        const entries = page.getByRole("region", { name: "Audit log" }).getByRole("row");
        await expect(entries.filter({ hasText: "AI_AUTO_REVERT" }).first()).toContainText(admin.email);
        await expect(entries.filter({ hasText: "AI_AUTO_ACTION" }).first()).toContainText("System");

        await openSettled(page, "/devtools/ai-autonomy");
        await page.getByRole("button", { name: "Pause" }).click();
        await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
      } finally {
        await admin.api.post(AUTONOMY, { data: { action: "pause" } });
      }
    },
  );
});
