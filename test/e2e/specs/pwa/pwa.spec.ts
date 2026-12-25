// F20 PWA: PWA-01..03.
//
// - components/PWARegister.tsx registers /sw.js (production builds only). The
//   script is lib/pwa/service-worker.js with the build stamp filled in.
// - Cache Storage may only ever hold /offline.html. Worker logic and the update
//   prompt are unit-tested in lib/__tests__/pwa.test.ts and
//   app/__tests__/pwa.update.test.tsx; here a real browser proves the result.
//
// Service workers are blocked for every other spec (playwright.config.ts
// use.serviceWorkers = "block"). Each test has its own context, so a worker and
// its cache end with the test.
import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

test.use({ serviceWorkers: "allow" });

/** Resolves once the worker controls the page, which is after its cache is filled. */
const waitForWorker = (page: Page) => page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");

const cachedPaths = (page: Page) =>
  page.evaluate(async () => {
    const names = await caches.keys();
    const requests = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
    return requests.flat().map(({ url }) => new URL(url).pathname);
  });

test(
  "PWA-01 the app is installable: worker, manifest and icons are served",
  { annotation: covers("/", "/sw.js", "/manifest.webmanifest") },
  async ({ page, request, baseURL }) => {
    await page.goto("/");
    await waitForWorker(page);
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.scope);
    expect(scope).toBe(`${new URL(baseURL!).origin}/`);

    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    const manifest = (await (await request.get(href!)).json()) as { start_url: string; icons: Array<{ src: string; type: string }> };
    expect(manifest.start_url).toBe("/app/dashboard");
    for (const icon of manifest.icons) {
      const response = await request.get(icon.src);
      expect(response.status(), icon.src).toBe(200);
      expect(response.headers()["content-type"]).toBe(icon.type);
    }
    expect((await request.get("/sw.js")).headers()["cache-control"]).toBe("no-cache");
  },
);

test(
  "PWA-02 without a connection every address shows the offline page in the reader's language",
  { annotation: covers("/offline.html") },
  async ({ page, context }) => {
    await page.goto("/app/invoices");
    await waitForWorker(page);

    await context.setOffline(true);
    await page.goto("/app/clients");
    await expect(page.getByRole("heading", { name: "You are offline" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();

    await page.context().addCookies([{ name: "invosmart.locale", value: "id", url: new URL(page.url()).origin }]);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Anda sedang offline" })).toBeVisible();

    // Back online the page reloads by itself, at the address that was asked for.
    await context.setOffline(false);
    await expect(page.getByRole("heading", { level: 1, name: "Klien" })).toBeVisible();
    await expect(page).toHaveURL(/\/app\/clients$/);
  },
);

test(
  "PWA-03 browsing, downloading a PDF and signing out leave nothing private in Cache Storage",
  { annotation: covers("/app/invoices", "/api/invoices/[id]/pdf") },
  async ({ isolatedUser }) => {
    const { page, factory } = isolatedUser;
    const invoice = await factory.createInvoice({ status: "SENT" });

    await page.goto("/app/dashboard");
    await waitForWorker(page);
    for (const path of ["/app/invoices", `/app/invoices/${invoice.id}`, "/app/clients"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
    const download = await page.evaluate(async (id) => {
      const [pdf, json] = await Promise.all([fetch(`/api/invoices/${id}/pdf`), fetch(`/api/invoices/${id}`)]);
      return [pdf, json].map(({ status, headers }) => ({ status, caching: headers.get("cache-control") }));
    }, invoice.id);
    expect(download).toEqual([
      { status: 200, caching: "private, no-store" },
      { status: 200, caching: "private, no-store" },
    ]);
    expect(await cachedPaths(page)).toEqual(["/offline.html"]);

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/login/);
    expect(await cachedPaths(page)).toEqual(["/offline.html"]);
  },
);
