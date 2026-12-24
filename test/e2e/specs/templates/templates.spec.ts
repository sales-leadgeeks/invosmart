// F6 Templates: TPL-01..04 (plan .plans/e2e-scenarios.md, "F6 Templates").
//
// Verified against the code:
// - /app/invoices/templates lists the workspace's templates as a table with
//   Use, Edit and Delete per row; /new and /<id> render TemplateEditor.tsx, the
//   same line editor as invoices plus a name. Viewers get the list only.
// - GET /api/invoices/templates needs read access; POST, PUT/DELETE
//   /api/invoices/templates/<id> and POST .../<id>/instantiate need write
//   access (canWriteWorkspace) and answer 403 "Workspace access denied"
//   before any lookup, so a VIEWER gets 403 in both WORKSPACE_AUTH_MODE values.
// - Instantiate creates a DRAFT invoice with the template's items and totals
//   (dueAt null unless given) and the UI opens it in
//   the editor, /app/invoices/<id>/edit.
import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import type { InvoiceItemInput, InvoiceRecord } from "../../support/api-factories";
import { InvoiceFormPage } from "../../pages/InvoiceFormPage";
import { formatMoney, invoiceHeading } from "../../support/ui";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

const tag = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

type TemplateRow = { id: string; name: string; client: string; items: InvoiceItemInput[]; total: number; subtotal: number; tax: number };

/** Names are plain text in the first cell. */
const templateRow = (page: Page, name: string) => page.getByRole("row").filter({ has: page.getByRole("cell", { name, exact: true }) });

test.describe("templates", () => {
  test(
    "TPL-01 a member creates a template; it is listed and GET /api/invoices/templates returns it",
    { annotation: covers("/app/invoices/templates", "/app/invoices/templates/new", "/api/invoices/templates") },
    async ({ persona }) => {
      const { page, api } = await persona("member");
      const input = { name: `E2E TPL-01 ${tag()}`, client: `Klien TPL-01 ${tag()}`, item: { name: "Retainer bulanan", qty: 3, price: 250_000 }, notes: "Bayar via transfer" };

      await page.goto("/app/invoices/templates");
      await expect(page.getByRole("heading", { level: 1, name: "Invoice templates" })).toBeVisible();
      await page.getByRole("link", { name: "New template" }).first().click();
      const form = new InvoiceFormPage(page);
      await page.getByLabel("Template name").fill(input.name);
      await form.fill({ client: input.client, notes: input.notes, items: [input.item] });
      const saved = page.waitForResponse(
        (r) => new URL(r.url()).pathname === "/api/invoices/templates" && r.request().method() === "POST",
      );
      await page.getByRole("button", { name: "Save template" }).click();
      const response = await saved;
      expect(response.status()).toBe(201);
      const { data: created } = (await response.json()) as { data: TemplateRow };

      await expect(page).toHaveURL(/\/app\/invoices\/templates$/);
      await expect(page.getByText("Template saved", { exact: true })).toBeVisible();
      await expect(templateRow(page, input.name)).toContainText(input.client);
      await expect(templateRow(page, input.name)).toContainText(formatMoney(832_500, "IDR"));

      const list = await api.get("/api/invoices/templates");
      expect(list.status()).toBe(200);
      const { data } = (await list.json()) as { data: TemplateRow[] };
      const listed = data.find((template) => template.id === created.id);
      expect(listed).toMatchObject({ name: input.name, client: input.client, items: [input.item], subtotal: 750_000, tax: 82_500, total: 832_500 });
    },
  );

  test(
    "TPL-02 'Use' instantiates a DRAFT invoice with the template items and opens it",
    { annotation: covers("/app/invoices/templates", "/api/invoices/templates/[id]/instantiate", "/app/invoices/[id]", "/api/invoices/[id]") },
    async ({ isolatedUser }) => {
      const { page, api, factory } = isolatedUser;
      const items = [
        { name: `Desain logo ${tag()}`, qty: 1, price: 1_500_000 },
        { name: `Revisi ${tag()}`, qty: 2, price: 200_000 },
      ];
      const template = (await factory.createTemplate({ name: `E2E TPL-02 ${tag()}`, client: `Klien TPL-02 ${tag()}`, items })) as unknown as TemplateRow;

      await page.goto("/app/invoices/templates");
      const instantiate = page.waitForResponse(
        (r) => new URL(r.url()).pathname === `/api/invoices/templates/${template.id}/instantiate` && r.request().method() === "POST",
      );
      await templateRow(page, template.name).getByRole("button", { name: `Create an invoice from ${template.name}` }).click();
      const response = await instantiate;
      expect(response.status()).toBe(201);
      const { data: invoice } = (await response.json()) as { data: InvoiceRecord };

      // Straight into the editor, so dates and quantities can be adjusted.
      await expect(page).toHaveURL(new RegExp(`/app/invoices/${invoice.id}/edit$`));
      await page.goto(`/app/invoices/${invoice.id}`);
      await expect(invoiceHeading(page, invoice.number)).toBeVisible();
      await expect(page.getByText("Draft", { exact: true })).toBeVisible();
      for (const item of items) await expect(page.getByText(item.name, { exact: true })).toBeVisible();

      const detail = await api.get(`/api/invoices/${invoice.id}`);
      expect(detail.status()).toBe(200);
      expect((await detail.json()).data).toMatchObject({
        status: "DRAFT",
        client: template.client,
        items,
        subtotal: template.subtotal,
        tax: template.tax,
        total: template.total,
      });
    },
  );

  test(
    "TPL-03 renaming and deleting a template is reflected in the list and the API",
    { annotation: covers("/app/invoices/templates", "/app/invoices/templates/[id]", "/api/invoices/templates/[id]", "/api/invoices/templates") },
    async ({ isolatedUser }) => {
      const { page, api, factory } = isolatedUser;
      const template = await factory.createTemplate({ name: `E2E TPL-03 ${tag()}` });
      const renamed = `E2E TPL-03 renamed ${tag()}`;

      await page.goto("/app/invoices/templates");
      await page.getByRole("link", { name: `Edit ${template.name}` }).click();
      const name = page.getByLabel("Template name");
      await expect(name).toHaveValue(template.name);
      await name.fill(renamed);
      const put = page.waitForResponse(
        (r) => new URL(r.url()).pathname === `/api/invoices/templates/${template.id}` && r.request().method() === "PUT",
      );
      await page.getByRole("button", { name: "Save template" }).click();
      expect((await put).status()).toBe(200);
      await expect(templateRow(page, renamed)).toBeVisible();
      await expect(templateRow(page, template.name)).toHaveCount(0);
      expect((await (await api.get(`/api/invoices/templates/${template.id}`)).json()).data.name).toBe(renamed);

      await page.getByRole("button", { name: `Delete ${renamed}` }).click();
      const del = page.waitForResponse(
        (r) => new URL(r.url()).pathname === `/api/invoices/templates/${template.id}` && r.request().method() === "DELETE",
      );
      await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
      expect((await del).status()).toBe(200);
      await expect(page.getByText("Template deleted", { exact: true })).toBeVisible();
      await expect(page.getByText("No templates yet")).toBeVisible();

      expect((await api.get(`/api/invoices/templates/${template.id}`)).status()).toBe(404);
      const { data } = (await (await api.get("/api/invoices/templates")).json()) as { data: TemplateRow[] };
      expect(data.map((row) => row.id)).not.toContain(template.id);
    },
  );

  test(
    "TPL-04 a VIEWER cannot create or instantiate a template (403) and gets no controls for it",
    { annotation: covers("/app/invoices/templates", "/api/invoices/templates", "/api/invoices/templates/[id]/instantiate") },
    async ({ persona, factory }) => {
      // `factory` acts as the owner persona, in the same RBAC workspace.
      const ownerTemplate = await factory.createTemplate({ name: `E2E TPL-04 owner ${tag()}` });
      const viewer = await persona("viewer");
      const name = `E2E TPL-04 ${tag()}`;

      await viewer.page.goto("/app/invoices/templates");
      await expect(viewer.page.getByRole("heading", { level: 1, name: "Invoice templates" })).toBeVisible();
      await expect(templateRow(viewer.page, ownerTemplate.name)).toBeVisible();
      for (const control of ["New template", "Create an invoice from", "Edit", "Delete"]) {
        await expect(viewer.page.getByRole("main").getByRole("link", { name: control }).or(viewer.page.getByRole("main").getByRole("button", { name: control }))).toHaveCount(0);
      }

      const direct = await viewer.api.post("/api/invoices/templates", { data: { name, client: "Klien viewer", items: [{ name: "x", qty: 1, price: 1 }] } });
      expect(direct.status()).toBe(403);
      const instantiate = await viewer.api.post(`/api/invoices/templates/${ownerTemplate.id}/instantiate`, { data: {} });
      expect(instantiate.status()).toBe(403);

      const { data } = (await (await viewer.api.get("/api/invoices/templates")).json()) as { data: TemplateRow[] };
      expect(data.map((row) => row.name)).not.toContain(name);
      expect(data.map((row) => row.id)).toContain(ownerTemplate.id);
    },
  );
});
