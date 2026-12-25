import { expect, type Locator, type Page } from "@playwright/test";

export type InvoiceFormItem = { name: string; qty: number | string; price: number | string };

/**
 * /app/invoices/new and /app/invoices/[id]/edit (components/invoices/InvoiceEditor.tsx),
 * in English, the e2e browser's language. Item fields repeat per line and are
 * addressed by index. Prices are typed in major units ("10.50"). A field error
 * is the element the input names in aria-describedby.
 */
export class InvoiceFormPage {
  readonly heading: Locator;
  readonly client: Locator;
  readonly currency: Locator;
  /** Calendar date, YYYY-MM-DD. */
  readonly dueAt: Locator;
  readonly notes: Locator;
  readonly addItemButton: Locator;
  readonly saveDraftButton: Locator;
  readonly sendButton: Locator;
  /** Live totals (dl): Subtotal, one line per tax, Total. */
  readonly totals: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole("heading", { level: 1, name: "New invoice" });
    this.client = page.getByRole("combobox", { name: "Client" });
    this.currency = page.getByLabel("Currency");
    this.dueAt = page.getByLabel(/^Due date/i);
    this.notes = page.getByLabel(/^Notes/);
    this.addItemButton = page.getByRole("button", { name: "Add item" });
    this.saveDraftButton = page.getByRole("button", { name: "Save draft" });
    this.sendButton = page.getByRole("button", { name: "Issue invoice" });
    this.totals = page.locator("dl").filter({ hasText: "Subtotal" });
  }

  async goto(): Promise<void> {
    await this.page.goto("/app/invoices/new");
    await expect(this.heading).toBeVisible();
  }

  item(index = 0): Locator {
    return this.page.getByRole("listitem", { name: `Item ${index + 1}`, exact: true });
  }

  itemName(index = 0): Locator {
    return this.item(index).getByLabel("Description");
  }

  itemQty(index = 0): Locator {
    return this.item(index).getByLabel("Quantity");
  }

  itemPrice(index = 0): Locator {
    return this.item(index).getByLabel("Price");
  }

  /** The message that belongs to a field. */
  async fieldError(field: Locator): Promise<Locator> {
    await expect(field).toHaveAttribute("aria-invalid", "true");
    const ids = ((await field.getAttribute("aria-describedby")) ?? "").split(/\s+/).filter(Boolean);
    return this.page.locator(ids.map((id) => `[id="${id}"]`).join(","));
  }

  async fill(input: { client?: string; dueAt?: string; notes?: string; currency?: string; items: InvoiceFormItem[] }): Promise<void> {
    if (input.client !== undefined) await this.client.fill(input.client);
    if (input.currency !== undefined) await this.currency.selectOption(input.currency);
    if (input.dueAt !== undefined) await this.dueAt.fill(input.dueAt);
    if (input.notes !== undefined) await this.notes.fill(input.notes);
    for (const [index, item] of input.items.entries()) {
      if (index > 0) await this.addItemButton.click();
      await this.itemName(index).fill(item.name);
      await this.itemQty(index).fill(String(item.qty));
      await this.itemPrice(index).fill(String(item.price));
    }
  }

  async saveDraft(): Promise<void> {
    await this.saveDraftButton.click();
  }
}
