// F3 Invoices: INV-01..11 (plan .plans/e2e-scenarios.md, "F3 Invoices").
//
// - /app/invoices/new and /app/invoices/[id]/edit render
//   components/invoices/InvoiceEditor.tsx (page object InvoiceFormPage). The
//   server computes every amount; the form only previews them.
// - A viewer gets a notice instead of the form, and 403 from the API.
// - /app/invoices is the list: status tabs with counts, search, sort, date
//   range, pages of 20 and bulk actions, all in the URL (lib/invoices/list.ts).
// - /app/dashboard is an overview of the active workspace.
// - Status, balance and history follow from payments and credit notes
//   (lib/invoices/ledger.ts); test/integration/db/ledger.test.ts has the rules.
// - Audit entries use entity "Invoice" / "Client" (lib/audit/auditLogger.ts);
//   the audit-logs `entity` filter is an exact, case-sensitive match.
import { expect, test } from "../../fixtures";
import { InvoiceFormPage } from "../../pages/InvoiceFormPage";
import { extractPdfText } from "../../../helpers/pdf-text";
import { mintInvoiceShareToken, tamperShareToken } from "../../support/share";
import type { InvoiceRecord } from "../../support/api-factories";
import { dashboardHeading, fact, formatMoney, invoiceHeading, statusTab, tableRow } from "../../support/ui";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

const idr = (amount: number) => formatMoney(amount, "IDR");

const PPN = { name: "PPN", rateBps: 1_100 };
/** What new workspaces charge by default (lib/tax-defaults.ts), computed independently. */
const withPpn = (subtotal: number) => ({ subtotal, tax: Math.round(subtotal * 0.11), total: subtotal + Math.round(subtotal * 0.11) });

const calendarDate = (days: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(Date.now() + days * 86_400_000));

test.describe("invoices: create and validate", () => {
  test(
    "INV-01 a member creates an invoice through the form; the detail page shows number, total and DRAFT; the list API has it",
    { tag: "@smoke", annotation: covers("/app/invoices/new", "/api/invoices", "/app/invoices/[id]", "/api/invoices/[id]") },
    async ({ persona }) => {
      const { page, api, factory } = await persona("member");
      const client = await factory.createClient();
      const items = [{ name: "E2E consulting", qty: 2, price: 500_000 }];
      const totals = withPpn(1_000_000);
      const dueOn = calendarDate(7);
      const notes = `INV-01 note ${Date.now()}`;

      const form = new InvoiceFormPage(page);
      await form.goto();
      // Picking the saved client links the invoice to it.
      await form.client.fill(client.name);
      await page.getByRole("option", { name: new RegExp(client.name) }).click();
      await expect(page.getByText("Linked to a saved client.")).toBeVisible();
      await form.fill({ dueAt: dueOn, notes, items });
      await expect(form.totals).toContainText(idr(totals.subtotal));
      await expect(form.totals).toContainText(idr(totals.total));

      const created = page.waitForResponse(
        (r) => new URL(r.url()).pathname === "/api/invoices" && r.request().method() === "POST",
      );
      await form.saveDraft();
      const response = await created;
      expect(response.status()).toBe(201);
      const { data: invoice } = (await response.json()) as { data: InvoiceRecord };

      await expect(page).toHaveURL(new RegExp(`/app/invoices/${invoice.id}$`));
      await expect(invoiceHeading(page, invoice.number)).toBeVisible();
      await expect(page.getByText("Draft", { exact: true })).toBeVisible();
      await expect(fact(page, /^Total$/)).toHaveText(idr(totals.total));
      await expect(fact(page, "PPN 11%")).toHaveText(idr(totals.tax));
      await expect(fact(page, "Subtotal")).toHaveText(idr(totals.subtotal));
      await expect(page.getByText(notes)).toBeVisible();

      expect(invoice).toMatchObject({
        client: client.name,
        clientId: client.id,
        status: "DRAFT",
        ...totals,
        taxes: [{ ...PPN, base: totals.subtotal, amount: totals.tax }],
        items,
        notes,
        // The end of the due day in the workspace's time zone.
        dueAt: new Date(`${dueOn}T23:59:59+07:00`).toISOString(),
      });
      const list = await api.get("/api/invoices");
      expect(list.status()).toBe(200);
      const { data } = (await list.json()) as { data: InvoiceRecord[] };
      expect(data.find((entry) => entry.id === invoice.id)).toMatchObject({ number: invoice.number, status: "DRAFT", total: totals.total });
    },
  );

  test(
    "INV-12 a dollar invoice with discounts and no tax keeps its cents from the form to the PDF",
    { annotation: covers("/app/invoices/new", "/app/invoices/[id]", "/api/invoices/[id]/pdf") },
    async ({ isolatedUser }) => {
      const { page, api } = isolatedUser;
      const form = new InvoiceFormPage(page);
      await form.goto();
      await form.fill({ client: "Acme Inc.", currency: "USD", items: [{ name: "Consulting", qty: 3, price: "10.50" }] });
      await form.item().getByLabel("Discount").fill("10%");
      await page.getByLabel(/^Discount on the total/).fill("3.35");
      await page.getByLabel("PPN 11%").uncheck();
      // 31.50 - 3.15 = 28.35; - 3.35 = 25.00
      await expect(form.totals).toContainText("$25.00");
      await form.sendButton.click();

      await expect(page.getByText("Sent", { exact: true })).toBeVisible();
      await expect(fact(page, /^Total$/)).toHaveText("$25.00");
      const id = new URL(page.url()).pathname.split("/").at(-1);
      expect((await (await api.get(`/api/invoices/${id}`)).json()).data).toMatchObject({ currency: "USD", subtotal: 2_835, discount: 335, tax: 0, total: 2_500 });
      const text = extractPdfText(await (await api.get(`/api/invoices/${id}/pdf`)).body());
      expect(text).toContain("$25.00");
      expect(text).not.toContain("Rp");
    },
  );

  test(
    "INV-08 submitting the empty form shows field errors and creates nothing",
    { annotation: covers("/app/invoices/new") },
    async ({ isolatedUser }) => {
      const { page, api } = isolatedUser;
      const posts: string[] = [];
      page.on("request", (request) => {
        if (request.method() === "POST" && new URL(request.url()).pathname === "/api/invoices") posts.push(request.url());
      });

      const form = new InvoiceFormPage(page);
      await form.goto();
      await form.saveDraft();

      await expect(await form.fieldError(form.client)).toContainText(["Pick a saved client or type a name.", "Enter a client"]);
      await expect(await form.fieldError(form.itemName(0))).toHaveText("Enter a description");
      await expect(await form.fieldError(form.itemPrice(0))).toHaveText("Enter a valid price");
      await expect(page).toHaveURL(/\/app\/invoices\/new$/);

      expect(posts).toEqual([]);
      const { data } = (await (await api.get("/api/invoices")).json()) as { data: InvoiceRecord[] };
      expect(data).toEqual([]);
    },
  );

  test(
    "INV-09 a VIEWER gets an explanation instead of the form, and 403 from the API",
    { annotation: covers("/app/invoices/new", "/api/invoices") },
    async ({ persona }) => {
      const { page, api } = await persona("viewer");
      await page.goto("/app/invoices/new");
      await expect(page.getByText("Your role in this workspace does not allow this.")).toBeVisible();
      await expect(new InvoiceFormPage(page).saveDraftButton).toHaveCount(0);

      const response = await api.post("/api/invoices", { data: { client: "Viewer", items: [{ name: "x", qty: 1, price: 1 }], dueAt: null } });
      expect(response.status()).toBe(403);
      expect(await response.json()).toMatchObject({ code: "WORKSPACE_ACCESS_DENIED" });
    },
  );
});

test.describe("invoices: detail, status, delete", () => {
  test(
    "INV-02 editing a draft recomputes the totals; changing an issued invoice asks for a reason and is recorded",
    { annotation: covers("/app/invoices/[id]/edit", "/api/invoices/[id]", "/app/invoices/[id]", "/api/admin/audit-logs") },
    async ({ isolatedUser }) => {
      const { page, api, factory } = isolatedUser;
      const invoice = await factory.createInvoice({ items: [{ name: "E2E consulting", qty: 2, price: 500_000 }] });
      const totals = withPpn(1_500_000);

      await page.goto(`/app/invoices/${invoice.id}`);
      await page.getByRole("link", { name: "Edit" }).click();
      const form = new InvoiceFormPage(page);
      await expect(form.itemQty()).toHaveValue("2");
      await form.itemQty().fill("3");
      await form.sendButton.click();
      await expect(fact(page, /^Total$/)).toHaveText(idr(totals.total));
      await expect(page.getByText("Sent", { exact: true })).toBeVisible();

      await page.getByRole("link", { name: "Edit" }).click();
      await expect(page.getByText("This invoice has already been issued")).toBeVisible();
      await form.itemQty().fill("4");
      await page.getByRole("button", { name: "Save revision" }).click();
      await expect(page.getByText("Enter a reason", { exact: true })).toBeVisible();
      await page.getByLabel("Reason for the change").fill("One more day");
      await page.getByRole("button", { name: "Save revision" }).click();
      await expect(fact(page, /^Total$/)).toHaveText(idr(withPpn(2_000_000).total));
      await expect(page.getByRole("listitem").filter({ hasText: "Changed after issuing" })).toContainText("One more day");

      await expect
        .poll(async () => {
          const response = await api.get("/api/admin/audit-logs?entity=Invoice&action=INVOICE_UPDATE");
          const { logs } = (await response.json()) as { logs: Array<{ entityId: string; userId: string; details: { total?: number } }> };
          return logs.filter((log) => log.entityId === invoice.id).map((log) => ({ userId: log.userId, total: log.details.total }));
        })
        .toContainEqual({ userId: isolatedUser.user.id, total: totals.total });
    },
  );

  test(
    "INV-03 issue, partial payment, rest: the balance, status, history, tabs and dashboard follow",
    { annotation: covers("/app/invoices/[id]", "/api/invoices/[id]", "/api/invoices/[id]/payments", "/app/invoices", "/app/dashboard") },
    async ({ isolatedUser }) => {
      const { page, api, factory } = isolatedUser;
      const invoice = await factory.createInvoice({ taxRate: 0, items: [{ name: "Work", qty: 1, price: 1_000_000 }] });
      await page.goto(`/app/invoices/${invoice.id}`);

      await page.getByRole("button", { name: "Mark as sent" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Mark as sent" }).click();
      await expect(page.getByText("Sent", { exact: true })).toBeVisible();

      const pay = async (amount?: string) => {
        await page.getByRole("button", { name: "Record payment" }).click();
        const dialog = page.getByRole("dialog", { name: "Record payment" });
        if (amount) await dialog.getByLabel("Amount (IDR)").fill(amount);
        await dialog.getByRole("button", { name: "Record payment" }).click();
        await expect(dialog).toBeHidden();
      };
      await pay("400.000");
      await expect(page.getByText("Partially paid", { exact: true })).toBeVisible();
      await expect(fact(page, "Balance due")).toHaveText(idr(600_000));
      await pay();
      await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
      await expect(fact(page, "Balance due")).toHaveText(idr(0));
      await expect(page.getByRole("listitem").filter({ hasText: "Payment received" })).toHaveCount(2);

      await page.goto("/app/invoices");
      await expect(statusTab(page, "Paid")).toContainText("1");
      await expect(statusTab(page, "Sent")).toContainText("0");
      await page.goto("/app/dashboard");
      await expect(fact(page, "Received this month")).toHaveText(idr(1_000_000));
      await expect(fact(page, "Outstanding")).toHaveText(idr(0));

      const body = (await (await api.get("/api/invoices")).json()) as { stats: { revenue: unknown }; filterCounts: Record<string, number> };
      expect(body.stats.revenue).toEqual([{ currency: "IDR", amount: 1_000_000 }]);
      expect(body.filterCounts).toMatchObject({ ALL: 1, PAID: 1, SENT: 0, DRAFT: 0 });
    },
  );

  test(
    "INV-13 credit note, duplicate and void from the detail page",
    {
      annotation: covers(
        "/app/invoices/[id]",
        "/api/invoices/[id]/credit-notes",
        "/api/invoices/[id]/credit-notes/[noteId]/pdf",
        "/api/invoices/[id]/duplicate",
        "/api/invoices/[id]/void",
      ),
    },
    async ({ isolatedUser }) => {
      const { page, api, factory } = isolatedUser;
      const invoice = await factory.createInvoice({ status: "SENT", taxRate: 0, items: [{ name: "Work", qty: 1, price: 1_000_000 }] });
      const menu = async (item: string) => {
        await page.getByRole("button", { name: "More actions" }).click();
        await page.getByRole("button", { name: item, exact: true }).click();
      };

      await page.goto(`/app/invoices/${invoice.id}`);
      await menu("Create credit note");
      const credit = page.getByRole("dialog", { name: "Create credit note" });
      await credit.getByLabel("Amount (IDR)").fill("250.000");
      await credit.getByLabel("Reason").fill("Late delivery");
      await credit.getByRole("button", { name: "Create credit note" }).click();
      await expect(fact(page, "Balance due")).toHaveText(idr(750_000));
      const pdf = page.getByRole("link", { name: /^CN-/ });
      expect((await api.get((await pdf.getAttribute("href"))!)).headers()["content-type"]).toBe("application/pdf");

      await menu("Duplicate");
      await expect(page).toHaveURL(/\/app\/invoices\/(?!new)[^/]+\/edit$/);
      const copyId = new URL(page.url()).pathname.split("/").at(-2)!;
      expect(copyId).not.toBe(invoice.id);
      const form = new InvoiceFormPage(page);
      await expect(form.client).toHaveValue(invoice.client);
      await form.sendButton.click();
      await expect(page).toHaveURL(new RegExp(`/app/invoices/${copyId}$`));

      await menu("Void invoice");
      const dialog = page.getByRole("dialog", { name: /^Void / });
      await dialog.getByLabel("Reason").fill("Created by mistake");
      await dialog.getByRole("button", { name: "Void invoice" }).click();
      await expect(page.getByText("This invoice was voided and can no longer be paid.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Record payment" })).toHaveCount(0);
      expect((await (await api.get(`/api/invoices/${copyId}`)).json()).data).toMatchObject({ status: "VOID", voidReason: "Created by mistake" });
    },
  );

  test(
    "INV-04 deleting a draft from the detail page removes it; an issued invoice cannot be deleted",
    { annotation: covers("/app/invoices/[id]", "/api/invoices/[id]", "/app/invoices") },
    async ({ isolatedUser }) => {
      const { page, api, factory } = isolatedUser;
      const issued = await factory.createInvoice({ status: "SENT" });
      const refused = await api.delete(`/api/invoices/${issued.id}`);
      expect(refused.status()).toBe(409);
      expect(await refused.json()).toMatchObject({ code: "INVOICE_NOT_DRAFT" });

      const invoice = await factory.createInvoice();
      await page.goto(`/app/invoices/${invoice.id}`);
      await page.getByRole("button", { name: "More actions" }).click();
      await page.getByRole("button", { name: "Delete" }).click();
      const dialog = page.getByRole("alertdialog");
      const deleted = page.waitForResponse(
        (r) => new URL(r.url()).pathname === `/api/invoices/${invoice.id}` && r.request().method() === "DELETE",
      );
      await dialog.getByRole("button", { name: "Delete" }).click();
      expect((await deleted).status()).toBe(204);

      await expect(page).toHaveURL(/\/app\/invoices$/);
      await expect(tableRow(page, issued.number)).toBeVisible();
      await expect(tableRow(page, invoice.number)).toHaveCount(0);
      expect((await api.get(`/api/invoices/${invoice.id}`)).status()).toBe(404);
    },
  );

  test(
    "INV-05 the PDF opens from the detail page, is named after the invoice and is not cached",
    { tag: "@smoke", annotation: covers("/app/invoices/[id]", "/api/invoices/[id]/pdf") },
    async ({ isolatedUser }) => {
      test.slow();
      const { page, api, factory } = isolatedUser;
      const invoice = await factory.createInvoice({ status: "SENT" });

      await page.goto(`/app/invoices/${invoice.id}`);
      await expect(invoiceHeading(page, invoice.number)).toBeVisible();
      await page.getByRole("button", { name: "More actions" }).click();
      const href = await page.getByRole("link", { name: "Open PDF" }).getAttribute("href");
      expect(href).toBe(`/api/invoices/${invoice.id}/pdf`);

      const response = await api.get(href!);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toContain("application/pdf");
      expect(response.headers()["content-disposition"]).toContain(invoice.number);
      expect(response.headers()["cache-control"]).toContain("no-store");
      const bytes = await response.body();
      expect(bytes.subarray(0, 4).toString("latin1")).toBe("%PDF");
      expect(extractPdfText(bytes)).toContain(invoice.number);
    },
  );

  test(
    "INV-07 with branding saved, the PDF still downloads with non-empty bytes",
    { annotation: covers("/api/workspaces/[id]", "/api/invoices/[id]/pdf") },
    async ({ isolatedUser }) => {
      test.slow();
      const { api, factory, user } = isolatedUser;
      const invoice = await factory.createInvoice({ status: "SENT" });

      const branding = { primaryColor: "#1E3A8A", fontFamily: "serif" };
      const saved = await api.patch(`/api/workspaces/${user.workspace.organizationId}`, { data: branding });
      expect(saved.status()).toBe(200);
      // The route lower-cases the colour.
      expect((await saved.json()).data).toMatchObject({ primaryColor: "#1e3a8a", fontFamily: "serif" });

      const pdf = await api.get(`/api/invoices/${invoice.id}/pdf`);
      expect(pdf.status()).toBe(200);
      expect(pdf.headers()["content-type"]).toContain("application/pdf");
      expect(pdf.headers()["content-disposition"]).toContain(invoice.number);
      const bytes = await pdf.body();
      expect(bytes.length).toBeGreaterThan(1000);
      expect(bytes.subarray(0, 4).toString("latin1")).toBe("%PDF");
    },
  );
});

test.describe("invoices: public share link", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test(
    "INV-06 /share/<id> with a valid token renders number and total without a session; a tampered token is 404",
    { annotation: covers("/share/[id]") },
    async ({ page, newApiUser }) => {
      const owner = await newApiUser("inv06");
      const invoice = await owner.factory.createInvoice({ status: "SENT" });
      const token = mintInvoiceShareToken(invoice.id);

      const response = await page.goto(`/share/${invoice.id}?token=${encodeURIComponent(token)}`);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { name: `Invoice ${invoice.number}` })).toBeVisible();
      await expect(fact(page, /^Total$/)).toHaveText(idr(invoice.total));
      // Still no session in this context.
      expect(await (await page.request.get("/api/auth/session")).json()).toEqual({});

      const tampered = await page.goto(`/share/${invoice.id}?token=${encodeURIComponent(tamperShareToken(token))}`);
      expect(tampered?.status()).toBe(404);
      await expect(page.getByRole("heading", { name: `Invoice ${invoice.number}` })).toHaveCount(0);

      // A valid token for another invoice does not open this one, and no token is 404 too.
      const other = await owner.factory.createInvoice();
      const crossed = await page.goto(`/share/${invoice.id}?token=${encodeURIComponent(mintInvoiceShareToken(other.id))}`);
      expect(crossed?.status()).toBe(404);
      expect((await page.goto(`/share/${invoice.id}`))?.status()).toBe(404);
    },
  );
});

test.describe("invoices: dashboard list and home", () => {
  test(
    "INV-10 the list pages, searches, sorts and filters on the server, and keeps it all in the URL",
    { annotation: covers("/app/invoices", "/api/invoices") },
    async ({ isolatedUser }) => {
      const { page, api, factory } = isolatedUser;
      const created: InvoiceRecord[] = [];
      for (let index = 0; index < 25; index += 1) {
        created.push(await factory.createInvoice({ client: `E2E list client ${String(index).padStart(2, "0")}`, items: [{ name: "Work", qty: 1, price: 1_000 + index }] }));
      }
      const newestFirst = [...created].reverse();
      const numbers = page.getByRole("link", { name: /^INV-\d{6}-/ });

      await page.goto("/app/invoices");
      await expect(numbers).toHaveText(newestFirst.slice(0, 20).map((invoice) => invoice.number));
      await expect(statusTab(page, "All")).toContainText("25");
      await expect(page.getByText("1–20 of 25")).toBeVisible();
      await page.getByRole("link", { name: "Next" }).click();
      await expect(numbers).toHaveText(newestFirst.slice(20).map((invoice) => invoice.number));
      await expect(page).toHaveURL(/page=2/);

      // A search starts at the first page again and survives a reload.
      await page.getByRole("searchbox").fill("client 07");
      await expect(numbers).toHaveText([created[7].number]);
      await expect(page).toHaveURL((url) => url.searchParams.get("q") === "client 07" && !url.searchParams.has("page"));
      await page.reload();
      await expect(numbers).toHaveText([created[7].number]);
      await page.getByRole("button", { name: "Clear filters" }).click();
      await expect(numbers).toHaveCount(20);

      await page.getByRole("link", { name: "Total" }).click();
      await expect(numbers.first()).toHaveText(created[0].number);
      await expect(page.getByRole("columnheader", { name: "Total" })).toHaveAttribute("aria-sort", "ascending");

      const body = (await (await api.get("/api/invoices?pageSize=5&page=2&sort=total&dir=desc")).json()) as { data: InvoiceRecord[]; pagination: unknown };
      expect(body.data.map(({ id }) => id)).toEqual(newestFirst.slice(5, 10).map(({ id }) => id));
      expect(body.pagination).toEqual({ page: 2, pageSize: 5, total: 25, pageCount: 5 });
    },
  );

  test(
    "INV-14 bulk actions change the selected invoices and report the ones that do not allow it",
    { annotation: covers("/app/invoices", "/api/invoices/bulk") },
    async ({ isolatedUser }) => {
      const { page, factory } = isolatedUser;
      const drafts = [await factory.createInvoice(), await factory.createInvoice()];
      const sent = await factory.createInvoice({ status: "SENT" });

      await page.goto("/app/invoices");
      const rowAt = (await tableRow(page, drafts[0].number).boundingBox())!.y;
      await page.getByRole("checkbox", { name: "Select all on this page" }).check();
      await expect(page.getByText("3 selected")).toBeVisible();
      // The actions are where the filters were; those cannot be reached meanwhile, and the rows stay where they are.
      await expect(page.getByRole("searchbox")).toBeHidden();
      expect((await tableRow(page, drafts[0].number).boundingBox())!.y).toBe(rowAt);
      await page.getByRole("button", { name: "Mark as sent" }).click();
      const dialog = page.getByRole("alertdialog", { name: "Mark as sent (2)?" });
      await dialog.getByRole("button", { name: "Mark as sent" }).click();
      await expect(page.getByText("2 updated")).toBeVisible();
      await expect(statusTab(page, "Sent")).toContainText("3");
      await expect(statusTab(page, "Draft")).toContainText("0");

      await page.getByRole("checkbox", { name: `Select ${sent.number}` }).check();
      await page.getByRole("button", { name: "Mark as paid" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Mark as paid" }).click();
      await expect(statusTab(page, "Paid")).toContainText("1");
      await expect(tableRow(page, sent.number)).toContainText("Paid");
      await expect(tableRow(page, drafts[0].number)).toContainText("Sent");
    },
  );

  test(
    "INV-11 /app opens the dashboard of the signed-in user's workspace",
    { annotation: covers("/app", "/app/dashboard") },
    async ({ isolatedUser }) => {
      const { page, user } = isolatedUser;
      await page.goto("/app");
      await expect(page).toHaveURL(/\/app\/dashboard$/);
      await expect(dashboardHeading(page)).toBeVisible();
      await expect(page.getByRole("button", { name: `${user.name}: switch workspace` })).toBeVisible();
    },
  );
});
