// F15 Uptime: UPT-01, UPT-02. playwright.env.ts monitors /api/health, which
// answers 200, and /api/invoices, which answers 401 without a session and is
// therefore down. Checks belong to the deployment, not to a workspace.
import { expect, test } from "../../fixtures";
import { E2E_APP_URL, E2E_SECRETS } from "../../playwright.env";
import { openSettled } from "../../support/ui";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

const HEALTH_URL = `${E2E_APP_URL}/api/health`;
const SIGNED_IN_URL = `${E2E_APP_URL}/api/invoices`;

test.describe("uptime monitoring", () => {
  test(
    "UPT-01 the uptime cron records checks that the platform administrator sees",
    { annotation: covers("/api/cron/uptime", "/app/admin/uptime") },
    async ({ api, persona }) => {
      expect((await api.get("/api/cron/uptime")).status(), "cron without bearer").toBe(401);
      const cron = await api.get("/api/cron/uptime", { headers: { authorization: `Bearer ${E2E_SECRETS.CRON_SECRET}` } });
      expect(cron.status()).toBe(200);
      expect(await cron.json()).toMatchObject({ success: true, checked: 2, down: 1 });

      const { page } = await persona("platformAdmin");
      await openSettled(page, "/app/admin/uptime");
      const today = page.getByRole("region", { name: "Last 24 hours" });
      await expect(today.getByRole("row").filter({ hasText: HEALTH_URL })).toContainText("Up");
      await expect(today.getByRole("row").filter({ hasText: HEALTH_URL })).toContainText("100%");
      await expect(today.getByRole("row").filter({ hasText: SIGNED_IN_URL })).toContainText("Down");
      await expect(page.getByRole("region", { name: "Latest checks" }).getByRole("row").filter({ hasText: SIGNED_IN_URL }).first()).toContainText("401");
    },
  );

  test(
    "UPT-02 the addresses can be checked at once, by platform administrators only",
    { annotation: covers("/api/admin/uptime", "/app/admin/uptime") },
    async ({ api, persona }) => {
      const { page } = await persona("platformAdmin");
      await openSettled(page, "/app/admin/uptime");
      await page.getByRole("button", { name: "Check now" }).click();
      await expect(page.getByText("Checked: 2. Down: 1.")).toBeVisible();

      // `api` is the owner of a workspace.
      expect((await api.post("/api/admin/uptime")).status()).toBe(403);
    },
  );
});
