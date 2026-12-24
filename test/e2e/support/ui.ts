// Locators for UI that many specs share. The e2e browser runs in English.
import type { Locator, Page } from "@playwright/test";

export { formatMoney } from "../../../lib/money";

/** A sidebar, dashboard or detail value: the <dd> next to a label, which a <dl> may group in a <div>. */
export const fact = (scope: Page | Locator, term: string | RegExp): Locator =>
  scope
    .locator("dl, dl div")
    .filter({ has: scope.locator("dt").filter({ hasText: term }) })
    .last()
    .locator("dd")
    .first();

export const invoiceHeading = (page: Page, number: string): Locator => page.getByRole("heading", { level: 1, name: number });

/** Greets by name, so only the prefix is stable. */
export const dashboardHeading = (page: Page): Locator => page.getByRole("heading", { level: 1, name: /^Hello, / });

/** A status filter on /app/invoices; its text ends with the count. */
export const statusTab = (page: Page, name: string): Locator =>
  page.getByRole("navigation", { name: "Status" }).getByRole("link", { name: new RegExp(`^${name}`) });

/** The table row that links to `name`. */
export const tableRow = (page: Page, name: string): Locator => page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });

/** Sends the open invoice page's email dialog; returns the dialog and the response. */
export const sendEmailFromPage = async (page: Page, invoiceId: string, to: string) => {
  await page.getByRole("button", { name: "Send by email" }).click();
  const dialog = page.getByRole("dialog", { name: "Send invoice by email" });
  await dialog.getByLabel("Recipient email").fill(to);
  const sent = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/invoices/${invoiceId}/send-email` && r.request().method() === "POST");
  await dialog.getByRole("button", { name: "Send email" }).click();
  return { dialog, response: await sent };
};

/** Starts an online payment from the invoice page with one provider. */
export const takePayment = async (page: Page, provider: "Midtrans" | "Stripe") => {
  await page.getByRole("button", { name: "Take payment" }).click();
  await page.getByRole("dialog", { name: "Take an online payment" }).getByRole("button", { name: new RegExp(provider) }).click();
};

/**
 * Opens a page and waits until it has settled. Next.js can lose a navigation
 * that starts while links are still being prefetched (docs/E2E_TESTING.md,
 * Product observations).
 */
export const openSettled = (page: Page, path: string) => page.goto(path, { waitUntil: "networkidle" });
