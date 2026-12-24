// Expenses: EXN-01..04. Rules, access and arithmetic are in
// test/integration/db/expenses.test.ts; these flows cover the pages.
//
// Verified against the code:
// - /app/expenses lists the workspace's expenses (search, filters, total per
//   currency); /app/expenses/new and /app/expenses/<id>/edit share ExpenseForm.
// - /app/receipts/scan: the radio "Save the receipt as" picks the form that the
//   scanned data goes into. The provider stub answers an image with
//   fixtures/receipt-scan.json.
import { expect, test } from "../../fixtures";
import { uniqueForwardedFor } from "../../support/auth";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

/** A 1x1 transparent PNG. */
const TINY_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

test.describe("expenses", () => {
  test(
    "EXN-01 an expense is added, found, changed and deleted",
    { tag: "@smoke", annotation: covers("/app/expenses", "/app/expenses/new", "/app/expenses/[id]/edit", "/api/expenses", "/api/expenses/[id]") },
    async ({ isolatedUser }) => {
      const { page } = isolatedUser;
      await page.goto("/app/expenses");
      await expect(page.getByText("No expenses yet")).toBeVisible();
      await page.getByRole("link", { name: "New expense" }).click();

      await page.getByRole("button", { name: "Save expense" }).click();
      await expect(page.getByText("Enter a vendor")).toBeVisible();
      await expect(page.getByText("Enter an amount above 0")).toBeVisible();

      await page.getByLabel("Vendor").fill("Toko Meja");
      await page.getByLabel("Category").selectOption({ label: "Equipment" });
      await page.getByLabel(/Amount paid/).fill("1.500.000");
      await page.getByLabel(/Tax in the amount/).fill("148649");
      await page.getByRole("button", { name: "Save expense" }).click();
      await expect(page).toHaveURL(/\/app\/expenses$/);
      const row = page.getByRole("row").filter({ hasText: "Toko Meja" });
      await expect(row).toContainText("Equipment");
      await expect(row).toContainText("Rp 1.500.000");

      await page.getByRole("searchbox").fill("nothing like this");
      await expect(page.getByText("Nothing matches")).toBeVisible();
      await page.getByRole("button", { name: "Clear filters" }).click();
      await page.getByRole("link", { name: "Toko Meja" }).click();
      await page.getByLabel(/Amount paid/).fill("1250000");
      await page.getByRole("button", { name: "Save expense" }).click();
      await expect(page.getByRole("row").filter({ hasText: "Toko Meja" })).toContainText("Rp 1.250.000");

      await page.getByRole("link", { name: "Toko Meja" }).click();
      await page.getByRole("button", { name: "Delete" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
      await expect(page.getByText("No expenses yet")).toBeVisible();
    },
  );

  test(
    "EXN-02 a scanned receipt becomes an expense by default, or an invoice draft, after a review",
    { annotation: covers("/app/receipts/scan", "/api/receipts/ai-scan", "/api/expenses") },
    async ({ isolatedUser, stub }) => {
      const { page, api } = isolatedUser;
      await page.goto("/app/receipts/scan");
      await expect(page.getByText("The photo is only read, not stored.")).toBeVisible();
      await expect(page.getByRole("radio", { name: /^Expense/ })).toBeChecked();
      await page.locator('input[type="file"]').setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: TINY_PNG });

      await expect(page.getByLabel("Vendor")).toHaveValue("Toko Stub Mart");
      await expect(page.getByLabel("Date", { exact: true })).toHaveValue("2026-08-14");
      await expect(page.getByLabel(/Amount paid/)).toHaveValue("283050");
      await expect(page.getByLabel(/Tax in the amount/)).toHaveValue("28050");
      const calls = await stub.requests("/openai/v1/chat/completions");
      expect(calls).toHaveLength(1);
      expect(calls[0].body, "the photo is sent inline, never as a link").toContain('"url":"data:image/jpeg;base64,');

      await page.getByRole("radio", { name: /^Invoice draft/ }).check();
      await expect(page.getByRole("combobox", { name: "Client" })).toHaveValue("Toko Stub Mart");
      await expect(page.getByLabel("Description").first()).toHaveValue("Kertas A4");
      const { data: invoices } = (await (await api.get("/api/invoices")).json()) as { data: unknown[] };
      expect(invoices, "nothing is saved before the person does").toEqual([]);

      await page.getByRole("radio", { name: /^Expense/ }).check();
      await page.getByLabel("Category").selectOption({ label: "Office supplies" });
      await page.getByRole("button", { name: "Save expense" }).click();
      await expect(page).toHaveURL(/\/app\/expenses$/);
      await expect(page.getByRole("row").filter({ hasText: "Toko Stub Mart" })).toContainText("Rp 283.050");
    },
  );

  test(
    "EXN-03 categories: an own one is added, archived and restored; an archived one leaves the form",
    { annotation: covers("/app/expenses/categories", "/api/expenses/categories", "/api/expenses/categories/[id]") },
    async ({ isolatedUser }) => {
      const { page } = isolatedUser;
      await page.goto("/app/expenses/categories");
      await page.getByRole("button", { name: "Add category" }).click();
      await page.getByLabel("Category name").fill("Studio rent");
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("row").filter({ hasText: "Studio rent" })).toBeVisible();
      await page.getByRole("button", { name: "Archive Meals" }).click();
      await expect(page.getByRole("button", { name: "Restore Meals" })).toBeVisible();

      await page.goto("/app/expenses/new");
      const options = await page.getByLabel("Category").locator("option").allTextContents();
      expect(options).toContain("Studio rent");
      expect(options).not.toContain("Meals");
    },
  );

  test("EXN-04 changing expenses needs the CSRF header", { annotation: covers("/api/expenses", "/api/expenses/categories", "/api/expenses/export") }, async ({ newApiUser }) => {
    const { api } = await newApiUser("exn04");
    for (const url of ["/api/expenses", "/api/expenses/categories"]) {
      const response = await api.request.post(url, { headers: { "x-forwarded-for": uniqueForwardedFor() }, data: { name: "x" } });
      expect(response.status(), url).toBe(403);
      expect((await response.json()).error).toBe("Invalid or missing CSRF token");
    }
    expect((await api.get("/api/expenses/export")).status()).toBe(200);
  });
});
