// F21 Static pages and health: PUB-01..06.
//
// - `/`, `/privacy` and `/terms` share app/(site)/layout.tsx (header, footer,
//   language switch) and need no session. The language is a cookie
//   (`invosmart.locale`), not part of the URL.
// - The legal pages show placeholders while COMPANY_* is unset, as it is here.
// - /app/help lives under /app, so PUB-02 runs as the default owner persona.
// - GET /api/health, /live and /ready answer without a session.
import { expect, test } from "../../fixtures";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

test.describe("public pages: signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test(
    "PUB-01 the home page leads to registration and keeps the chosen language on other pages",
    { tag: "@smoke", annotation: covers("/", "/privacy", "/auth/register") },
    async ({ page }) => {
      const response = await page.goto("/");
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: "Send the invoice. InvoSmart does the reminding." })).toBeVisible();

      const footer = page.getByRole("contentinfo");
      await footer.getByRole("button", { name: "Indonesia" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Kirim invoicenya. InvoSmart yang mengingatkan." })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", "id");

      await footer.getByRole("link", { name: "Kebijakan privasi" }).click();
      await expect(page).toHaveURL(/\/privacy$/);
      await expect(page.getByRole("heading", { level: 1, name: "Kebijakan privasi" })).toBeVisible();

      await page.getByRole("banner").getByRole("link", { name: "Buat akun" }).click();
      await expect(page).toHaveURL(/\/auth\/register$/);
    },
  );

  test(
    "PUB-06 the things around the headline come together at their steps while the page is scrolled, and lie there at once with less motion",
    { annotation: covers("/") },
    async ({ page }) => {
      const pen = page.locator(".desk-piece").nth(1);
      const step = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Write", exact: true }) });
      const inStep = async () => {
        const [thing, around] = [(await pen.boundingBox())!, (await step.boundingBox())!];
        return thing.y >= around.y - 1 && thing.y + thing.height <= around.y + around.height + 1;
      };
      for (const reducedMotion of ["no-preference", "reduce"] as const) {
        await page.emulateMedia({ reducedMotion });
        await page.goto("/");
        await expect.poll(inStep).toBe(reducedMotion === "reduce");
        await page.evaluate(() => window.scrollTo(0, window.innerHeight));
        await expect.poll(inStep).toBe(true);
      }
    },
  );

  test(
    "PUB-04 the privacy policy and the terms are marked as drafts and show what is still open",
    { annotation: covers("/privacy", "/terms") },
    async ({ page }) => {
      for (const [path, heading] of [
        ["/privacy", "Privacy policy"],
        ["/terms", "Terms of service"],
      ]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
        await expect(page.getByRole("status").filter({ hasText: "Draft, not reviewed by a lawyer" })).toBeVisible();
        await expect(page.locator("mark", { hasText: "[company name]" }).first()).toBeVisible();
      }
    },
  );

  test(
    "PUB-05 search engines find the public pages only, and signed links send no referrer",
    { annotation: covers("/robots.txt", "/sitemap.xml", "/auth/login", "/auth/forgot", "/auth/reset", "/share/[id]", "/receipts/[id]/verify") },
    async ({ page, request }) => {
      const sitemap = await (await request.get("/sitemap.xml")).text();
      expect([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url).pathname)).toEqual(["/", "/auth/login", "/auth/register", "/privacy", "/terms"]);
      expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /app/");

      const robots = page.locator('meta[name="robots"]').last();
      for (const path of ["/", "/auth/login", "/auth/register?callbackUrl=%2Fapp%2Fclients", "/privacy", "/terms"]) {
        await page.goto(path);
        await expect(robots, path).toHaveAttribute("content", "index, follow");
        await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
      }
      for (const path of ["/auth/forgot", "/auth/reset", "/share/unknown?token=x", "/receipts/unknown/verify?token=x"]) {
        const response = await page.goto(path);
        await expect(robots, path).toHaveAttribute("content", /noindex/);
        expect(response?.headers()["referrer-policy"], path).toBe("no-referrer");
      }
    },
  );

  test(
    "PUB-03 the health endpoints answer without a session and reveal nothing",
    { tag: "@smoke", annotation: covers("/api/health", "/api/health/live", "/api/health/ready") },
    async ({ request }) => {
      for (const path of ["/api/health", "/api/health/live"]) {
        const response = await request.get(path);
        expect(response.status(), path).toBe(200);
        expect(await response.json()).toEqual({ status: "ok", timestamp: expect.any(String) });
      }
      const ready = await request.get("/api/health/ready", { headers: { "x-request-id": "e2e-health-check" } });
      expect(ready.status()).toBe(200);
      expect(await ready.json()).toEqual({ status: "ok", checks: { db: "ok" }, timestamp: expect.any(String) });
      expect(ready.headers()["x-request-id"]).toBe("e2e-health-check");
    },
  );
});

test.describe("public pages: signed in", () => {
  test(
    "PUB-02 the help page answers questions, and public pages link back to the app",
    { annotation: covers("/app/help", "/") },
    async ({ page }) => {
      await page.goto("/app/dashboard");
      await page.getByRole("button", { name: "Account menu" }).click();
      await page.getByRole("link", { name: "Help" }).click();
      await expect(page).toHaveURL(/\/app\/help$/);
      await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "How do I send an invoice?" })).toBeVisible();

      await page.goto("/");
      await expect(page.getByRole("banner").getByRole("link", { name: "Open the app" })).toHaveAttribute("href", "/app/dashboard");
    },
  );
});
