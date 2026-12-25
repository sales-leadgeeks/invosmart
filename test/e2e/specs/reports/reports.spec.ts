// Reports: RPT-01..03. The arithmetic is in test/integration/db/reports.test.ts;
// these flows cover the page, its filters and its exports.
//
// Verified against the code:
// - /app/reports?report=<aging|revenue|tax|cash-flow|profit>; filters live in the
//   URL and are passed on to GET /api/reports/<report>/export.
// - /app/dashboard/insight, the older revenue page, redirects to /app/reports.
import { expect, test } from "../../fixtures";
import { readXlsx } from "../../../helpers/xlsx";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

const DAY = 86_400_000;

test.describe("reports", () => {
  test(
    "RPT-01 receivables show an overdue balance by client; every report opens from its tab",
    { tag: "@smoke", annotation: covers("/app/reports") },
    async ({ isolatedUser, guards }) => {
      const { page, factory } = isolatedUser;
      const late = await factory.createInvoice({ client: "PT Terlambat", status: "SENT", dueAt: new Date(Date.now() - 40 * DAY), items: [{ name: "Retainer", qty: 1, price: 200_000 }] });
      await page.goto("/app/dashboard/insight");
      await expect(page).toHaveURL(/\/app\/reports$/);
      const row = page.getByRole("row").filter({ hasText: "PT Terlambat" });
      await expect(row).toContainText(new Intl.NumberFormat("id-ID").format(late.total));

      for (const [tab, text] of [
        ["Revenue by client", "Average days to pay"],
        ["Tax", "Output tax after credit notes"],
        ["Cash flow", "Expected receipts by week"],
      ]) {
        await page.getByRole("navigation", { name: "Reports" }).getByRole("link", { name: tab }).click();
        await expect(page.getByText(text).first()).toBeVisible();
      }
      await page.getByRole("link", { name: "Profit" }).click();
      await expect(page.getByText("There is nothing in IDR between")).toBeVisible();
      expect(guards.pageErrors.map((error) => error.message)).toEqual([]);
    },
  );

  test(
    "RPT-02 the profit report follows the chosen basis and period, and the export has the same numbers",
    { annotation: covers("/app/reports", "/api/reports/[report]/export", "/api/expenses") },
    async ({ isolatedUser }) => {
      const { page, api, factory } = isolatedUser;
      await factory.createInvoice({ status: "SENT", items: [{ name: "Work", qty: 1, price: 1_000_000 }] });
      await page.goto("/app/expenses/new");
      await page.getByLabel("Vendor").fill("Toko");
      await page.getByLabel("Category").selectOption({ label: "Travel and transport" });
      await page.getByLabel(/Amount paid/).fill("250000");
      await page.getByRole("button", { name: "Save expense" }).click();
      await expect(page).toHaveURL(/\/app\/expenses$/);

      await page.goto("/app/reports?report=profit");
      const total = page.getByRole("row", { name: /^Total/ });
      await expect(total).toContainText("-Rp 250.000");
      await page.getByLabel("Income", { exact: true }).selectOption("invoiced");
      await expect(total).toContainText("Rp 750.000");
      await expect(page.getByText("Expenses by category")).toBeVisible();

      const href = await page.getByRole("link", { name: "Excel (.xlsx)" }).getAttribute("href");
      const [{ rows }] = readXlsx(await (await api.get(href!)).body());
      expect(rows.at(-1)!.slice(1, 4).map(({ value }) => value)).toEqual([1_000_000, 250_000, 750_000]);

      await page.getByLabel("Period").selectOption("last-year");
      await expect(page.getByText("There is nothing in IDR between")).toBeVisible();
    },
  );

  test("RPT-03 the AI summary is written on request from money received", { annotation: covers("/app/insight", "/api/ai/invoice-insight") }, async ({ isolatedUser, stub }) => {
    const { page, factory } = isolatedUser;
    const invoice = await factory.createInvoice({ client: "PT Lunas", status: "SENT", items: [{ name: "Work", qty: 1, price: 400_000 }] });
    await factory.payInvoiceViaMidtrans(invoice);
    await page.goto("/app/insight");
    await expect(page.getByRole("listitem").filter({ hasText: "PT Lunas" })).toBeVisible();
    expect(await stub.requests("/openai/v1/chat/completions")).toHaveLength(0);
    await page.getByRole("button", { name: "Write a summary" }).click();
    await expect(page.getByText(/^Canned stub insight/)).toBeVisible();
    await expect(page.getByText(/^Canned stub recommendation/)).toBeVisible();
    expect(await stub.requests("/openai/v1/chat/completions")).toHaveLength(1);
  });
});
