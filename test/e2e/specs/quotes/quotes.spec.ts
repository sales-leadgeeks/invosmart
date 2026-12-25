// QUO-01..03 and PORT-01: quotes from the editor to the invoice, and what the
// client sees through signed links. Races, roles, foreign workspaces and
// tokens are in test/integration/db/{quotes,portal}.test.ts.
import { expect, test } from "../../fixtures";
import { InvoiceFormPage } from "../../pages/InvoiceFormPage";
import { fact, formatMoney, tableRow } from "../../support/ui";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

test(
  "QUO-01 a quote is written, emailed, accepted by the client without an account, and becomes one invoice",
  {
    tag: "@smoke",
    annotation: covers(
      "/app/quotes",
      "/app/quotes/new",
      "/app/quotes/[id]",
      "/share/quotes/[id]",
      "/api/quotes",
      "/api/quotes/[id]/send-email",
      "/api/quotes/[id]/convert",
      "/api/share/quote-decision",
    ),
  },
  async ({ isolatedUser, stub, browser }) => {
    const { page, factory } = isolatedUser;
    const client = await factory.createClient();

    await page.goto("/app/quotes");
    await expect(page.getByText("No quotes yet")).toBeVisible();
    await page.getByRole("main").getByRole("link", { name: "New quote" }).click();
    const form = new InvoiceFormPage(page);
    await form.client.fill(client.name);
    await page.getByRole("option", { name: new RegExp(client.name) }).click();
    await form.fill({ items: [{ name: "Website redesign", qty: 2, price: "7.500.000" }] });
    await page.getByRole("button", { name: "Save quote" }).click();
    const heading = page.getByRole("heading", { level: 1, name: /QUO-\d{6}-\d{3}/ });
    await expect(heading).toContainText("Draft");
    const total = formatMoney(16_650_000, "IDR");
    await expect(fact(page, /^Total$/)).toHaveText(total);

    await page.getByRole("button", { name: "Send by email" }).click();
    const dialog = page.getByRole("dialog", { name: "Send quote" });
    await expect(dialog.getByLabel("Recipient email")).toHaveValue(client.email!);
    await dialog.getByRole("button", { name: "Send email" }).click();
    await expect(heading).toContainText("Sent");

    const [email] = (await stub.requests("/resend/emails")).filter(({ json }) => [(json as { to: string | string[] }).to].flat().includes(client.email!));
    const link = /https?:\/\/\S+\/share\/quotes\/\S+/.exec((email.json as { text: string }).text)![0];
    const recipient = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
    await recipient.goto(new URL(link).pathname + new URL(link).search);
    await expect(recipient.getByRole("heading", { level: 1, name: /Quote QUO-/ })).toBeVisible();
    await recipient.getByRole("button", { name: "Accept quote" }).click();
    await expect(recipient.getByText("Enter your name")).toBeVisible();
    await recipient.getByLabel("Your name").fill("Budi Santoso");
    await recipient.getByRole("button", { name: "Accept quote" }).click();
    await expect(recipient.getByText("This quote was accepted")).toBeVisible();
    await expect(recipient.getByRole("button", { name: "Accept quote" })).toHaveCount(0);
    await recipient.context().close();

    await page.reload();
    await expect(page.getByText("Answered by Budi Santoso through the link.")).toBeVisible();
    const quoteUrl = page.url();
    await page.getByRole("button", { name: "Create invoice" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /INV-\d{6}-\d{3}/ })).toContainText("Draft");
    await expect(fact(page, /^Total$/)).toHaveText(total);
    const invoiceUrl = page.url();
    await page.goto(quoteUrl);
    await expect(page.getByRole("button", { name: "Create invoice" })).toHaveCount(0);
    await page.getByRole("link", { name: "Open invoice" }).click();
    await expect(page).toHaveURL(invoiceUrl);
  },
);

test(
  "QUO-02 a member shares the link, changes the quote, records a refusal, and revises it",
  { annotation: covers("/app/quotes/[id]", "/app/quotes/[id]/edit", "/api/quotes/[id]", "/api/quotes/[id]/status", "/api/quotes/[id]/decision") },
  async ({ isolatedUser }) => {
    const { page, context } = isolatedUser;
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const form = new InvoiceFormPage(page);
    await page.goto("/app/quotes/new");
    await form.fill({ client: "Walk-in client", items: [{ name: "Consulting", qty: 1, price: "500.000" }] });
    await page.getByRole("button", { name: "Save quote" }).click();
    await page.getByRole("button", { name: "Mark as sent" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Mark as sent" }).click();
    await page.getByRole("button", { name: "Copy link" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("/share/quotes/");

    await page.getByRole("link", { name: "Edit" }).click();
    await expect(page.getByText(/can only accept the new version/)).toBeVisible();
    await form.itemPrice().fill("600.000");
    await page.getByRole("button", { name: "Save quote" }).click();
    await expect(fact(page, /^Total$/)).toHaveText(formatMoney(666_000, "IDR"));

    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("button", { name: "Mark as declined" }).click();
    const dialog = page.getByRole("dialog", { name: "Mark as declined" });
    await dialog.getByLabel("Reason").fill("Too expensive");
    await dialog.getByRole("button", { name: "Mark as declined" }).click();
    await expect(page.getByText("Too expensive")).toBeVisible();

    await page.getByRole("link", { name: "Edit" }).click();
    await form.itemPrice().fill("400.000");
    await page.getByRole("button", { name: "Save quote" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /QUO-/ })).toContainText("Draft");

    await page.goto("/app/quotes?status=draft");
    await expect(page.getByRole("row").filter({ hasText: "Walk-in client" })).toContainText(formatMoney(444_000, "IDR"));
    await page.getByRole("link", { name: /^QUO-/ }).click();
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("No quotes yet")).toBeVisible();
  },
);

test(
  "PORT-01 the portal link shows the client's invoices, balance and statement until it is replaced",
  {
    annotation: covers(
      "/app/clients/[id]",
      "/share/clients/[id]",
      "/share/[id]",
      "/api/clients/[id]/portal",
      "/api/clients/[id]/statement",
      "/api/share/clients/[id]/statement",
      "/api/share/invoices/[id]/pdf",
    ),
  },
  async ({ isolatedUser, browser }) => {
    const { page, context, api, factory } = isolatedUser;
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const client = await factory.createClient();
    const invoice = await factory.createInvoice({ client: client.name, clientId: client.id, status: "SENT", items: [{ name: "Work", qty: 1, price: 1_000_000 }], taxRate: 0 });
    const draft = await factory.createInvoice({ client: client.name, clientId: client.id });
    expect((await api.post(`/api/invoices/${invoice.id}/payments`, { data: { amount: 400_000, paidAt: new Date().toISOString(), method: "bank_transfer" } })).status()).toBe(201);

    await page.goto(`/app/clients/${client.id}`);
    const copyPortalLink = async () => {
      await page.getByRole("button", { name: "Copy link" }).click();
      const read = () => page.evaluate(() => navigator.clipboard.readText());
      await expect.poll(read).toContain("/share/clients/");
      const url = new URL(await read());
      return url.pathname + url.search;
    };
    const portal = await copyPortalLink();

    const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const guest = await visitor.newPage();
    await guest.goto(portal);
    await expect(guest.getByRole("heading", { level: 1, name: client.name })).toBeVisible();
    await expect(guest.getByText("To be paid").locator("..")).toContainText(formatMoney(600_000, "IDR"));
    await expect(tableRow(guest, invoice.number)).toContainText("Partially paid");
    await expect(guest.getByText(draft.number)).toHaveCount(0);
    await expect(guest.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

    const file = visitor.waitForEvent("request", (request) => new URL(request.url()).pathname.endsWith("/statement"));
    await guest.getByRole("button", { name: "Download statement" }).click();
    const statementUrl = (await file).url();
    expect(statementUrl).toContain(`/api/share/clients/${client.id}/statement?`);
    expect((await visitor.request.get(statementUrl)).headers()["content-type"]).toBe("application/pdf");

    await guest.getByRole("link", { name: invoice.number }).click();
    await expect(guest.getByRole("heading", { level: 1, name: new RegExp(invoice.number) })).toBeVisible();
    await expect(guest.getByRole("button", { name: "Pay now" })).toBeVisible();
    const pdf = await guest.getByRole("link", { name: "Open PDF" }).getAttribute("href");
    expect((await visitor.request.get(pdf!)).headers()["content-type"]).toBe("application/pdf");

    await page.getByRole("button", { name: "Replace link" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Replace link" }).click();
    await expect(page.getByText("The link was replaced").first()).toBeVisible();
    const gone = await guest.goto(portal);
    expect(gone?.status()).toBe(404);
    await expect(guest.getByRole("heading", { level: 1, name: "This link does not work" })).toBeVisible();
    expect((await guest.goto(await copyPortalLink()))?.status()).toBe(200);
    await visitor.close();
  },
);
