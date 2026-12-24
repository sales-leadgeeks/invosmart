// F13 Settings and profile: SET-01..SET-06 (plan .plans/e2e-scenarios.md, "F13 Settings and profile").
//
// Verified against the code:
// - Locale (lib/i18n/context.tsx): the server renders the language of the
//   `invosmart.locale` cookie; "Save language" writes the cookie and PATCHes
//   /api/user/locale.
// - Theme (context/ThemeContext.tsx): changes show at once (`--color-primary`
//   on <html>, `invosmart.theme` cookie); "Save theme" PUTs /api/user/theme.
//   GET /api/user/theme overrides the cookie when signed in.
// - Branding belongs to the workspace: the form PATCHes /api/workspaces/[id]
//   and documents of every member use it.
// - /app/profile is the account page; its flows are in specs/auth/account.spec.ts.
// - /app/settings/api: link "OpenAPI document" -> /api/openapi.json (public,
//   OpenAPI 3.0.3 "InvoSmart API"); the page does not print the workspace name:
//   ApiKeyManager is bound to resolveWorkspaceContext(userId) (the active
//   workspace) and lists GET /api/workspaces/<activeId>/api-keys.
//
// Every mutating scenario runs as isolatedUser, so no persona is altered.
import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import { LOCALE_COOKIE } from "../../../../lib/i18n/core";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

const isApi = (method: string, path: string) => (response: { url(): string; request(): { method(): string } }) =>
  response.request().method() === method && new URL(response.url()).pathname === path;

const htmlPrimaryVar = (page: Page) =>
  page.evaluate(() => document.documentElement.style.getPropertyValue("--color-primary").trim());

test.describe("settings and profile", () => {
  test(
    "SET-01 switching the language to Indonesian persists via /api/user/locale and survives a reload",
    { annotation: covers("/app/settings/language", "/api/user/locale") },
    async ({ isolatedUser }) => {
      const { page, api } = isolatedUser;

      const localeCookie = async () => (await page.context().cookies()).find(({ name }) => name === LOCALE_COOKIE)?.value;
      const before = await api.get("/api/user/locale");
      expect(before.status()).toBe(200);
      expect(await before.json()).toMatchObject({ data: { locale: "en" } });

      await page.goto("/app/settings/language");
      await expect(page.getByRole("heading", { level: 1, name: "Language" })).toBeVisible();

      await page.getByRole("radio", { name: "Bahasa Indonesia" }).check();
      const [patched] = await Promise.all([
        page.waitForResponse(isApi("PATCH", "/api/user/locale")),
        page.getByRole("button", { name: "Save language" }).click(),
      ]);
      expect(patched.status()).toBe(200);
      expect(await patched.json()).toMatchObject({ data: { locale: "id" } });
      await expect(page.getByRole("heading", { level: 1, name: "Bahasa" })).toBeVisible();
      await expect(page.getByText("Bahasa tersimpan")).toBeVisible();
      expect(await localeCookie()).toBe("id");

      const after = await api.get("/api/user/locale");
      expect(after.status()).toBe(200);
      expect(await after.json()).toMatchObject({ data: { locale: "id" } });

      // The server renders the chosen language from the cookie, and signing in
      // on another device takes it from the account.
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("lang", "id");
      await expect(page.getByRole("button", { name: "Simpan bahasa" })).toBeVisible();
      await expect(page.getByRole("radio", { name: "Bahasa Indonesia" })).toBeChecked();
    },
  );

  test(
    "SET-02 the theme shows at once, is saved to the account and comes back without the cookie",
    { annotation: covers("/app/settings/theme", "/api/user/theme") },
    async ({ isolatedUser }) => {
      const { page, api } = isolatedUser;
      const primary = "#12a4b6";
      const primaryRgb = "18 164 182";

      await page.goto("/app/settings/theme");
      await expect(page.getByRole("heading", { level: 1, name: "Theme" })).toBeVisible();
      await page.getByRole("radio", { name: "Light" }).check();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await page.getByLabel("Color code").fill(primary);
      await expect.poll(() => htmlPrimaryVar(page)).toBe(primaryRgb);

      const [saved] = await Promise.all([
        page.waitForResponse(isApi("PUT", "/api/user/theme")),
        page.getByRole("button", { name: "Save theme" }).click(),
      ]);
      expect(saved.status()).toBe(200);
      await expect(page.getByText("Theme saved")).toBeVisible();
      expect(await (await api.get("/api/user/theme")).json()).toEqual({ data: { primary, mode: "light" } });

      await page.context().clearCookies({ name: "invosmart.theme" });
      await page.reload();
      await expect.poll(() => htmlPrimaryVar(page)).toBe(primaryRgb);
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await expect(page.getByLabel("Color code")).toHaveValue(primary);
    },
  );

  test(
    "SET-03 branding is checked, previewed, saved to the workspace and shown after a reload",
    { annotation: covers("/app/settings/branding", "/api/workspaces/[id]") },
    async ({ isolatedUser }) => {
      const { page, user } = isolatedUser;
      const logoUrl = "https://logo.invosmart.test/logo.svg";
      await page.route(logoUrl, (route) =>
        route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="130" height="60"/>' }),
      );

      await page.goto("/app/settings/branding");
      await expect(page.getByRole("heading", { level: 1, name: "Branding" })).toBeVisible();
      const logo = page.getByLabel("Logo address");
      const color = page.getByLabel("Color code");
      const font = page.getByLabel("Document font");
      const save = page.getByRole("button", { name: "Save branding" });

      await logo.fill("http://insecure.example/logo.png");
      await color.fill("#12");
      await save.click();
      await expect(page.getByText("Enter a public address that starts with https://.")).toBeVisible();
      await expect(page.getByText("Enter a color code such as #1e3a8a.")).toBeVisible();

      await logo.fill(logoUrl);
      await color.fill("#1e3a8a");
      await font.selectOption("serif");
      await expect(page.getByRole("img", { name: "Logo address" })).toBeVisible();
      const [patched] = await Promise.all([page.waitForResponse(isApi("PATCH", `/api/workspaces/${user.workspace.organizationId}`)), save.click()]);
      expect((await patched.json()).data).toMatchObject({ logoUrl, primaryColor: "#1e3a8a", fontFamily: "serif" });
      await expect(page.getByText("Branding saved")).toBeVisible();

      await page.reload();
      await expect(logo).toHaveValue(logoUrl);
      await expect(color).toHaveValue("#1e3a8a");
      await expect(font).toHaveValue("serif");
    },
  );

  test(
    "SET-04 the account page changes the name and shows it in the session",
    { annotation: covers("/app/profile", "/api/account") },
    async ({ isolatedUser }) => {
      const { page, api, user } = isolatedUser;
      await page.goto("/app/profile");
      await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
      await expect(page.getByLabel("Name", { exact: true })).toHaveValue(user.name);
      await expect(page.getByText(user.email).first()).toBeVisible();

      const name = `${user.name} Baru`;
      await page.getByLabel("Name", { exact: true }).fill(name);
      const saved = page.waitForResponse(isApi("PATCH", "/api/account"));
      await page.getByRole("button", { name: "Save", exact: true }).click();
      expect((await saved).status()).toBe(200);
      const { user: sessionUser } = (await (await api.get("/api/auth/session")).json()) as { user: { name: string } };
      expect(sessionUser.name).toBe(name);
    },
  );

  test(
    "SET-06 the API settings page links the OpenAPI document and manages keys of the active workspace",
    { annotation: covers("/app/settings/api", "/api/openapi.json") },
    async ({ isolatedUser }) => {
      const { page, api, factory, user } = isolatedUser;
      const personal = user.workspace.organizationId;
      const { key: personalKey } = await factory.createApiKey(personal, { name: `SET-06 personal ${Date.now()}` });
      const second = await factory.createWorkspace({ name: `SET-06 second ${Date.now()}` });
      const { key: secondKey } = await factory.createApiKey(second.organizationId, { name: `SET-06 second ${Date.now()}` });
      const active = (await factory.listWorkspaces()).find((membership) => membership.active);
      expect(active?.organizationId, "createWorkspace makes the new workspace active").toBe(second.organizationId);

      const openApi = await api.get("/api/openapi.json");
      expect(openApi.status()).toBe(200);
      const document = (await openApi.json()) as { openapi: string; info: { title: string }; paths: Record<string, unknown> };
      expect(document.openapi).toMatch(/^3\./);
      expect(document.info.title).toBe("InvoSmart API");
      expect(Object.keys(document.paths)).toContain("/invoices");

      await page.goto("/app/settings/api");
      await expect(page.getByRole("heading", { level: 1, name: "API" })).toBeVisible();
      await expect(page.getByRole("link", { name: "OpenAPI document" })).toHaveAttribute("href", "/api/openapi.json");
      await expect(page.getByRole("heading", { level: 2, name: "API keys" })).toBeVisible();
      await expect(page.getByRole("listitem").filter({ hasText: secondKey.name as string })).toBeVisible();
      await expect(page.getByText(personalKey.name as string)).toHaveCount(0);

      await factory.switchWorkspace(personal);
      await page.reload();
      await expect(page.getByRole("listitem").filter({ hasText: personalKey.name as string })).toBeVisible();
      await expect(page.getByText(secondKey.name as string)).toHaveCount(0);
    },
  );
});
