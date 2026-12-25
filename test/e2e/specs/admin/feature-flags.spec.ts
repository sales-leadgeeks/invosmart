// F14 Feature flags: FLAG-01, FLAG-02. Flags belong to the deployment, so no
// workspace role can see or change them. Everything runs in one database with
// one worker: FLAG-01 deletes the flag it creates, whatever fails.
import { expect, test, type Api } from "../../fixtures";
import { openSettled } from "../../support/ui";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

const FLAGS_API = "/api/admin/feature-flags";
const FLAG_KEY = "bayesian_ab_overlay";

type Flag = { id: string; key: string; enabled: boolean };

async function listFlags(api: Api): Promise<Flag[]> {
  const response = await api.get(FLAGS_API);
  expect(response.status(), "GET feature flags as platform admin").toBe(200);
  return ((await response.json()) as { data: Flag[] }).data;
}

const removeFlag = async (api: Api) => {
  const flag = (await listFlags(api)).find(({ key }) => key === FLAG_KEY);
  if (flag) expect((await api.delete(`${FLAGS_API}/${flag.id}`)).status()).toBe(204);
};

test.describe("feature flags", () => {
  test(
    "FLAG-01 a new flag hides the statistics of an experiment, for everyone or all but some people, until it is switched on or deleted",
    { annotation: covers(FLAGS_API, "/api/admin/feature-flags/[id]", "/app/admin/feature-flags", "/app/admin/experiments/[id]") },
    async ({ persona }) => {
      const { api, page, factory } = await persona("platformAdmin");
      const experimentId = await factory.createExperiment();
      const statistics = page.getByRole("columnheader", { name: "Chance to be best" });
      const openExperiment = async () => {
        await openSettled(page, `/app/admin/experiments/${experimentId}`);
        await expect(page.getByRole("heading", { level: 1, name: `Experiment ${experimentId}` })).toBeVisible();
      };
      await removeFlag(api);
      try {
        await openExperiment();
        await expect(statistics, "on by default").toBeVisible();

        await openSettled(page, "/app/admin/feature-flags");
        await page.getByRole("button", { name: "New flag" }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel("Key").fill(FLAG_KEY);
        await dialog.getByLabel("Name").fill("Statistics of experiments");
        await dialog.getByRole("button", { name: "Save flag" }).click();
        await expect(page.getByText("Flag saved")).toBeVisible();
        const row = page.getByRole("row").filter({ hasText: FLAG_KEY });
        await expect(row).toContainText("Off");
        await openExperiment();
        await expect(statistics).toHaveCount(0);

        await openSettled(page, "/app/admin/feature-flags");
        await row.getByRole("button", { name: "Switch on: Statistics of experiments" }).click();
        await expect(row.getByRole("button", { name: "Switch off: Statistics of experiments" })).toBeVisible();
        await openExperiment();
        await expect(statistics).toBeVisible();

        await openSettled(page, "/app/admin/feature-flags");
        await row.getByRole("button", { name: "Delete Statistics of experiments" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Delete flag" }).click();
        await expect(row).toHaveCount(0);
        expect((await listFlags(api)).some(({ key }) => key === FLAG_KEY)).toBe(false);
      } finally {
        await removeFlag(api);
      }
    },
  );

  test(
    "FLAG-02 workspace roles get 403 and visitors 401 from the API",
    { annotation: covers(FLAGS_API, "/api/admin/feature-flags/[id]") },
    async ({ api, persona, playwright, baseURL }) => {
      const body = { key: `e2e_flag02_${Date.now().toString(36)}`, name: "FLAG-02 must not be created", enabled: false };
      const member = await persona("member");
      expect((await member.api.post(FLAGS_API, { data: body })).status(), "MEMBER POST").toBe(403);
      expect((await member.api.get(FLAGS_API)).status(), "MEMBER GET").toBe(403);
      // `api` is the owner of a workspace.
      expect((await api.post(FLAGS_API, { data: body })).status(), "OWNER POST").toBe(403);
      expect((await api.patch(`${FLAGS_API}/any`, { data: { enabled: true } })).status(), "OWNER PATCH").toBe(403);
      expect((await api.delete(`${FLAGS_API}/any`)).status(), "OWNER DELETE").toBe(403);

      const anonymous = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
      try {
        expect((await anonymous.get(FLAGS_API)).status(), "anonymous GET").toBe(401);
      } finally {
        await anonymous.dispose();
      }
      const admin = await persona("platformAdmin");
      expect((await listFlags(admin.api)).some((flag) => flag.key === body.key)).toBe(false);
    },
  );
});
