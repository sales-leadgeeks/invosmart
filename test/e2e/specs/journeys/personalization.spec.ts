// JRN-05 (plan .plans/e2e-scenarios.md, "Cross-feature journeys"): one user
// personalises the app (language, theme, PDF branding) and the settings hold
// together across pages and a reload.
//
// Verified against the code (details in specs/settings/settings.spec.ts and
// specs/invoices/invoices.spec.ts):
// - Language and theme belong to the account, branding to the workspace.
// - "Buka PDF" on the invoice page is a link to /api/invoices/<id>/pdf.
import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import { invoiceHeading } from "../../support/ui";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

const isApi = (method: string, path: string) => (response: { url(): string; request(): { method(): string } }) =>
  response.request().method() === method && new URL(response.url()).pathname === path;

const htmlPrimaryVar = (page: Page) =>
  page.evaluate(() => document.documentElement.style.getPropertyValue("--color-primary").trim());

test(
  "JRN-05 language id -> theme color -> PDF download -> branding saved, echoed and shown after a reload",
  {
    annotation: covers(
      "/app/settings/language",
      "/api/user/locale",
      "/app/settings/theme",
      "/api/user/theme",
      "/app/invoices/[id]",
      "/api/invoices/[id]/pdf",
      "/app/settings/branding",
      "/api/workspaces/[id]",
    ),
  },
  async ({ isolatedUser }) => {
    test.slow();
    const { page, api, factory, user } = isolatedUser;
    const navigation = page.getByRole("navigation", { name: /^(Main navigation|Navigasi utama)$/ });

    // 1. Language: Indonesian.
    await page.goto("/app/settings/language");
    await expect(navigation.getByRole("link", { name: "Clients" })).toBeVisible();
    await page.getByRole("radio", { name: "Bahasa Indonesia" }).check();
    const [locale] = await Promise.all([
      page.waitForResponse(isApi("PATCH", "/api/user/locale")),
      page.getByRole("button", { name: "Save language" }).click(),
    ]);
    expect(locale.status()).toBe(200);
    expect(await locale.json()).toMatchObject({ data: { locale: "id" } });
    await expect(page.getByRole("heading", { level: 1, name: "Bahasa" })).toBeVisible();
    await expect(navigation.getByRole("link", { name: "Klien" })).toBeVisible();

    // 2. Theme color.
    const primary = "#0f766e";
    const primaryRgb = "15 118 110";
    await page.goto("/app/settings/theme");
    await page.getByLabel("Kode warna").fill(primary);
    const [theme] = await Promise.all([
      page.waitForResponse(isApi("PUT", "/api/user/theme")),
      page.getByRole("button", { name: "Simpan tema" }).click(),
    ]);
    expect(theme.status()).toBe(200);
    expect(await theme.json()).toMatchObject({ data: { primary } });
    await expect(page.getByText("Tema tersimpan")).toBeVisible();
    await expect.poll(() => htmlPrimaryVar(page)).toBe(primaryRgb);

    // 3. PDF download from the invoice page (the theme follows the user).
    const invoice = await factory.createInvoice({ status: "SENT" });
    await page.goto(`/app/invoices/${invoice.id}`);
    await expect(invoiceHeading(page, invoice.number)).toBeVisible();
    await expect.poll(() => htmlPrimaryVar(page)).toBe(primaryRgb);
    await page.getByRole("button", { name: "Tindakan lain" }).click();
    const pdf = await api.get((await page.getByRole("link", { name: "Buka PDF" }).getAttribute("href"))!);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toContain("application/pdf");
    expect(pdf.headers()["content-disposition"]).toContain(invoice.number);
    expect((await pdf.body()).subarray(0, 4).toString("latin1")).toBe("%PDF");

    // 4. Branding, taking over the theme color.
    await page.goto("/app/settings/branding");
    await expect(page.getByRole("heading", { level: 1, name: "Branding" })).toBeVisible();
    await page.getByRole("button", { name: "Pakai warna tema saya" }).click();
    await page.getByLabel("Font dokumen").selectOption("serif");
    const [branding] = await Promise.all([
      page.waitForResponse(isApi("PATCH", `/api/workspaces/${user.workspace.organizationId}`)),
      page.getByRole("button", { name: "Simpan branding" }).click(),
    ]);
    expect((await branding.json()).data).toMatchObject({ logoUrl: null, primaryColor: primary, fontFamily: "serif" });
    await page.reload();
    await expect(page.getByLabel("Kode warna")).toHaveValue(primary);
    await expect(page.getByLabel("Font dokumen")).toHaveValue("serif");

    // Language and theme still hold after the reload.
    await expect(navigation.getByRole("link", { name: "Klien" })).toBeVisible();
    await expect.poll(() => htmlPrimaryVar(page)).toBe(primaryRgb);
    expect(await (await api.get("/api/user/locale")).json()).toMatchObject({ data: { locale: "id" } });

    // The branded PDF still renders.
    const branded = await api.get(`/api/invoices/${invoice.id}/pdf`);
    expect(branded.status()).toBe(200);
    expect((await branded.body()).subarray(0, 4).toString("latin1")).toBe("%PDF");
  },
);
