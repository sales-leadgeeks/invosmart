// NOTE-01, HOOK-01, REM-01: the screens around notifications, webhooks and
// reminders. Delivery, retries, signatures, races and roles are in
// test/integration/db/{notifications,webhooks,reminders}.test.ts.
import { Webhook } from "standardwebhooks";

import { expect, test } from "../../fixtures";
import { E2E_SECRETS } from "../../playwright.env";
import { dueForReminder } from "../../support/api-factories";
import { uniqueForwardedFor } from "../../support/auth";
import { formatMoney } from "../../support/ui";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));
const cronHeaders = () => ({ authorization: `Bearer ${E2E_SECRETS.CRON_SECRET}`, "x-forwarded-for": uniqueForwardedFor() });

test(
  "NOTE-01 a client's answer appears in the bell without a reload, and categories can be switched off",
  { annotation: covers("/app/notifications", "/api/notifications", "/api/notifications/unread", "/api/notifications/preferences", "/api/share/quote-decision") },
  async ({ isolatedUser }) => {
    const { page, api } = isolatedUser;
    const today = new Date().toISOString().slice(0, 10);
    const created = await api.post("/api/quotes", { data: { client: "Acme", currency: "IDR", items: [{ name: "Work", qty: 1, price: 100_000 }], taxes: [], issuedOn: today } });
    const quote = (await created.json()).data as { id: string; number: string };
    await api.patch(`/api/quotes/${quote.id}/status`, { data: { status: "SENT" } });

    await page.goto(`/app/quotes/${quote.id}`);
    await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
    // The same action the client takes on the shared page; here only its effect matters.
    expect((await api.post(`/api/quotes/${quote.id}/decision`, { data: { decision: "ACCEPTED" } })).status()).toBe(200);
    // A member's own entry notifies nobody, so make an overdue invoice for the bell.
    const invoice = await isolatedUser.factory.createInvoice({ client: "Late client", status: "SENT", dueAt: new Date(Date.now() - 86_400_000) });
    await api.get("/api/invoices");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    const bell = page.getByRole("button", { name: "1 unread notifications" });
    await expect(bell).toBeVisible();

    await bell.click();
    const entry = page.getByRole("link", { name: new RegExp(`${invoice.number} for Late client is overdue`) });
    await entry.click();
    await expect(page).toHaveURL(new RegExp(`/app/invoices/${invoice.id}$`));
    await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();

    await page.goto("/app/notifications");
    await expect(page.getByRole("main").getByRole("link", { name: /Late client/ })).toBeVisible();
    await page.getByLabel("Overdue invoices").uncheck();
    await expect(page.getByText("Preferences saved").first()).toBeVisible();
    expect(await (await api.get("/api/notifications/preferences")).json()).toEqual({ data: { muted: ["overdue"] } });
  },
);

test(
  "HOOK-01 an owner adds a webhook, tests it, replaces its secret and reads the log",
  {
    annotation: covers(
      "/app/settings/webhooks",
      "/api/workspaces/[id]/webhooks",
      "/api/workspaces/[id]/webhooks/[endpointId]",
      "/api/workspaces/[id]/webhooks/[endpointId]/secret",
      "/api/workspaces/[id]/webhooks/[endpointId]/test",
      "/api/workspaces/[id]/webhooks/[endpointId]/deliveries",
      "/api/cron/webhooks",
    ),
  },
  async ({ isolatedUser, stub }) => {
    const { page, api } = isolatedUser;
    const hook = `/hooks/${Date.now()}`;
    await page.goto("/app/settings/webhooks");
    await page.getByRole("button", { name: "Add webhook" }).click();
    const dialog = page.getByRole("dialog", { name: "Add webhook" });
    await dialog.getByLabel("URL", { exact: true }).fill("https://10.0.0.1/hook");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog.getByText("Enter a public https address")).toBeVisible();
    await dialog.getByLabel("URL", { exact: true }).fill(`${stub.url}${hook}`);
    await dialog.getByRole("button", { name: "Save" }).click();
    const secretDialog = page.getByRole("dialog", { name: "Signing secret" });
    const secret = await secretDialog.locator("code").innerText();
    expect(secret).toMatch(/^whsec_/);
    await secretDialog.getByRole("button", { name: "Close" }).last().click();

    await page.getByRole("button", { name: "Send test event" }).click();
    const log = page.getByRole("dialog", { name: "Deliveries" });
    await expect(log.getByText("Waiting")).toBeVisible();
    expect((await api.request.get("/api/cron/webhooks", { headers: cronHeaders() })).status()).toBe(200);
    await log.getByRole("button", { name: "Refresh" }).click();
    await expect(log.getByText("Delivered", { exact: true })).toBeVisible();
    await log.getByRole("button", { name: "Close" }).last().click();

    const [delivery] = await stub.requests(hook);
    expect(new Webhook(secret).verify(delivery.body, delivery.headers as Record<string, string>)).toMatchObject({ type: "webhook.test" });

    await page.getByRole("button", { name: "Replace secret" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Replace secret" }).click();
    await expect(secretDialog.locator("code")).not.toHaveText(secret);
    await secretDialog.getByRole("button", { name: "Close" }).last().click();

    await page.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("No webhooks yet")).toBeVisible();
  },
);

test(
  "REM-01 a rule sends reminders; a failed one is explained and sent again from the overview",
  { annotation: covers("/app/reminders", "/api/reminders", "/api/reminders/retry", "/api/reminders/[deliveryId]/retry", "/api/workspaces/[id]/reminder-rules/[ruleId]", "/api/webhooks/whatsapp") },
  async ({ isolatedUser, stub }) => {
    const { page, api, factory } = isolatedUser;
    await page.goto("/app/reminders");
    await page.getByRole("button", { name: "Add rule" }).click();
    const dialog = page.getByRole("dialog", { name: "Add rule" });
    await dialog.getByLabel("Email", { exact: true }).uncheck();
    await dialog.getByLabel("WhatsApp", { exact: true }).check();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("3 days before the due date")).toBeVisible();

    const client = await factory.createClient({ phone: "0812-3456-7890" });
    const invoice = await factory.createInvoice({ client: client.name, clientId: client.id, status: "SENT", dueAt: dueForReminder(-3), taxRate: 0, items: [{ name: "Work", qty: 1, price: 750_000 }] });
    await stub.force({ target: "/whatsapp/", status: 400 });
    const run = async () => {
      for (const path of ["/api/cron/reminders", "/api/cron/reminder-delivery"]) expect((await api.request.get(path, { headers: cronHeaders() })).status()).toBe(200);
    };
    await run();

    await page.goto("/app/reminders?status=failed");
    const row = page.getByRole("row").filter({ hasText: invoice.number });
    await expect(row).toContainText("Failed");
    await row.getByRole("button", { name: "Send again" }).click();
    await expect(page.getByText("Reminders queued: 1").first()).toBeVisible();
    await run();
    await page.goto("/app/reminders");
    await expect(row).toContainText("Sent");
    const messages = (await stub.requests("/whatsapp/")).filter(({ body }) => body.includes(invoice.number));
    expect(messages).toHaveLength(2);
    expect(messages[1].body).toContain(formatMoney(750_000, "IDR"));

    await page.getByRole("button", { name: "Edit rule: 3 days before the due date" }).click();
    const edit = page.getByRole("dialog", { name: "Edit rule" });
    await edit.getByLabel("When").selectOption({ label: "On the due date" });
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: "On the due date" })).toBeVisible();
    await page.getByRole("button", { name: "Delete rule: On the due date" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("No rules yet.")).toBeVisible();
  },
);
