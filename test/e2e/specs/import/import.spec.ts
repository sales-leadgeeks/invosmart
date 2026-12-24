// CSV import: IMPT-01..03. Parsing, duplicates, retries and access are in
// test/integration/db/import.test.ts; these flows cover the pages.
//
// Verified against the code:
// - /app/clients/import and /app/invoices/import (ImportWizard): choose a file,
//   check the suggested columns, "Check the file" (writes nothing), import.
// - The example files are static: /examples/<clients|invoices>-<en|id>.csv.
import { expect, test } from "../../fixtures";
import { uniqueForwardedFor } from "../../support/auth";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

const csv = (name: string, lines: string[]) => ({ name, mimeType: "text/csv", buffer: Buffer.from(lines.join("\r\n")) });

test.describe("CSV import", () => {
  test(
    "IMPT-01 invoices with Indonesian numbers are checked, imported and paid; the same file adds nothing again",
    { tag: "@smoke", annotation: covers("/app/invoices/import", "/api/invoices/import", "/app/invoices") },
    async ({ isolatedUser }) => {
      const { page, api } = isolatedUser;
      const file = csv("lama.csv", [
        "Nomor Invoice;Nama Klien;Tanggal Terbit;Status;Tanggal Bayar;Deskripsi;Jumlah;Harga;Tarif Pajak",
        "2024-1;PT Maju;31/01/2024;Lunas;10/02/2024;Desain;2;1.500.000;11%",
        "2024-1;PT Maju;31/01/2024;Lunas;10/02/2024;Hosting;1;250.000;11%",
        "2024-2;PT Maju;31/02/2024;Terkirim;;Foto;1;100.000;",
      ]);
      await page.goto("/app/invoices");
      await page.getByRole("link", { name: "Import" }).first().click();
      await page.locator('input[type="file"]').setInputFiles(file);
      await expect(page.getByLabel("Numbers in the file")).toHaveValue("comma");
      await expect(page.getByLabel("Unit price")).toContainText("Harga");
      await page.getByRole("button", { name: "Check the file" }).click();
      await expect(page.getByText("Nothing has been saved yet.")).toBeVisible();
      await expect(page.getByRole("row").filter({ hasText: "2024-1" }).last()).toContainText("Rp 3.607.500");
      await expect(page.getByText('Issue date "31/02/2024" is not a date in the chosen format')).toBeVisible();
      const list = async () => ((await (await api.get("/api/invoices")).json()) as { data: Array<{ number: string; status: string; total: number }> }).data;
      expect(await list()).toEqual([]);

      await page.getByRole("button", { name: "Import invoices (1)" }).click();
      await expect(page.getByText("Added: 1")).toBeVisible();
      await expect(page.getByText("Left out: 1")).toBeVisible();
      expect((await list()).map(({ number, status, total }) => [number, status, total])).toEqual([["2024-1", "PAID", 3_607_500]]);

      await page.getByRole("button", { name: "Import another file" }).click();
      await page.locator('input[type="file"]').setInputFiles(file);
      await page.getByRole("button", { name: "Check the file" }).click();
      await expect(page.getByText("There is nothing new to import in this file.")).toBeVisible();
      await expect(page.getByRole("button", { name: /^Import invoices/ })).toBeDisabled();
    },
  );

  test(
    "IMPT-02 clients are imported from the example file after choosing a column by hand",
    { annotation: covers("/app/clients/import", "/api/clients/import", "/app/clients") },
    async ({ isolatedUser }) => {
      const { page } = isolatedUser;
      await page.goto("/app/clients/import");
      const download = page.waitForEvent("download");
      await page.getByRole("link", { name: "Download an example" }).click();
      const example = await (await download).path();
      await page.locator('input[type="file"]').setInputFiles({ name: "contoh.csv", mimeType: "text/csv", buffer: (await import("node:fs")).readFileSync(example) });

      await page.getByLabel(/^Name/).selectOption({ label: "Not in the file" });
      await page.getByRole("button", { name: "Check the file" }).click();
      await expect(page.getByText("Choose a column for every required field.")).toBeVisible();
      await page.getByLabel(/^Name/).selectOption({ label: "Name" });
      await page.getByRole("button", { name: "Check the file" }).click();
      await page.getByRole("button", { name: "Import clients (2)" }).click();
      await page.getByRole("link", { name: "View clients" }).click();
      await expect(page.getByRole("row").filter({ hasText: "PT Maju Jaya" })).toContainText("keuangan@majujaya.example");
    },
  );

  test("IMPT-03 a file that is not CSV is refused, and an import needs the CSRF header", { annotation: covers("/api/clients/import", "/api/invoices/import") }, async ({ isolatedUser }) => {
    const { page, api } = isolatedUser;
    await page.goto("/app/clients/import");
    await page.locator('input[type="file"]').setInputFiles({ name: "klien.csv", mimeType: "text/csv", buffer: Buffer.from("PK\u0003\u0004\u0000") });
    await expect(page.getByText("This is not a CSV file.")).toBeVisible();
    for (const kind of ["clients", "invoices"]) {
      const response = await api.request.post(`/api/${kind}/import`, {
        headers: { "x-forwarded-for": uniqueForwardedFor() },
        multipart: { mode: "preview", file: csv("a.csv", ["name", "x"]) },
      });
      expect(response.status(), kind).toBe(403);
      expect((await response.json()).error).toBe("Invalid or missing CSRF token");
    }
  });
});
