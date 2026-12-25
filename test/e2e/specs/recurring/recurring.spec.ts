// REC-01..03: recurring invoices from the UI to the cron job. The date rules,
// parallel runs and email failures are in test/integration/db/recurring.test.ts.
import { expect, test } from "../../fixtures";
import { InvoiceFormPage } from "../../pages/InvoiceFormPage";
import { E2E_SECRETS } from "../../playwright.env";
import { uniqueForwardedFor } from "../../support/auth";
import { fact, formatMoney, tableRow } from "../../support/ui";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

test(
  "REC-01 a schedule with automatic sending creates, emails and lists its invoice; a second run adds nothing",
  {
    annotation: covers(
      "/app/invoices/recurring/new",
      "/app/invoices/recurring",
      "/app/invoices/recurring/[id]",
      "/api/invoices/recurring",
      "/api/cron/recurring-invoices",
    ),
  },
  async ({ isolatedUser, stub }) => {
    const { page, api, factory } = isolatedUser;
    const client = await factory.createClient();
    const runCron = () =>
      api.request.get("/api/cron/recurring-invoices", {
        headers: { authorization: `Bearer ${E2E_SECRETS.CRON_SECRET}`, "x-forwarded-for": uniqueForwardedFor() },
      });

    await page.goto("/app/invoices/recurring");
    await expect(page.getByText("No schedules yet")).toBeVisible();
    await page.getByRole("main").getByRole("link", { name: "New schedule" }).click();
    const form = new InvoiceFormPage(page);
    await form.client.fill(client.name);
    await page.getByRole("option", { name: new RegExp(client.name) }).click();
    await form.fill({ items: [{ name: "Retainer", qty: 1, price: "1.000.000" }] });
    await expect(page.getByText("Next invoices").locator("..")).toContainText(/\d{4}, \d/);
    await page.getByLabel("Email each invoice automatically").check();
    await page.getByRole("button", { name: "Save schedule" }).click();

    await expect(page.getByRole("heading", { level: 1, name: client.name })).toBeVisible();
    await expect(page.getByText("Nothing has been created yet.")).toBeVisible();
    const total = formatMoney(1_110_000, "IDR");
    await expect(fact(page, /^Total$/)).toHaveText(total);

    expect((await runCron()).status()).toBe(200);
    expect((await runCron()).status()).toBe(200);
    await page.reload();
    const invoiceLinks = page.getByRole("link", { name: /^INV-/ });
    await expect(invoiceLinks).toHaveCount(1);
    await expect(page.getByRole("row").filter({ has: invoiceLinks })).toContainText("Sent");
    const emails = (await stub.requests("/resend/emails")).filter(({ json }) => [(json as { to: string | string[] }).to].flat().includes(client.email!));
    expect(emails).toHaveLength(1);

    await page.goto("/app/invoices/recurring");
    await expect(tableRow(page, client.name)).toContainText("Every month");
    await expect(tableRow(page, client.name)).toContainText(total);
  },
);

test(
  "REC-02 a schedule made from an invoice can be paused, edited and deleted",
  {
    annotation: covers(
      "/app/invoices/recurring/new",
      "/app/invoices/recurring/[id]",
      "/app/invoices/recurring/[id]/edit",
      "/api/invoices/recurring/[id]",
      "/api/invoices/recurring/[id]/status",
    ),
  },
  async ({ isolatedUser }) => {
    const { page, factory } = isolatedUser;
    const invoice = await factory.createInvoice({ taxRate: 0, items: [{ name: "Hosting", qty: 1, price: 250_000 }] });

    await page.goto(`/app/invoices/${invoice.id}`);
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("button", { name: "Repeat on a schedule" }).click();
    const form = new InvoiceFormPage(page);
    await expect(form.client).toHaveValue(invoice.client);
    await expect(form.itemPrice()).toHaveValue("250000");
    await page.getByLabel("Repeats").selectOption({ label: "Every 3 months" });
    // Automatic sending needs a saved client; this one is only a name.
    await page.getByLabel("Email each invoice automatically").check();
    await page.getByRole("button", { name: "Save schedule" }).click();
    await expect(page.getByText("Automatic sending needs a saved client with an email address.").first()).toBeVisible();
    await page.getByLabel("Email each invoice automatically").uncheck();
    await page.getByRole("button", { name: "Save schedule" }).click();

    await expect(fact(page, "Repeats")).toHaveText("Every 3 months");
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByText("Paused", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Resume" }).click();
    await expect(page.getByText("Active", { exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Edit" }).click();
    await form.itemPrice().fill("300.000");
    await page.getByRole("button", { name: "Save schedule" }).click();
    await expect(fact(page, /^Total$/)).toHaveText(formatMoney(300_000, "IDR"));

    await page.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(page).toHaveURL(/\/app\/invoices\/recurring$/);
    await expect(page.getByText("No schedules yet")).toBeVisible();
  },
);
