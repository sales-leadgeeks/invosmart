import { expect, type Locator, type Page } from "@playwright/test";

export type ClientFormInput = {
  name?: string;
  company?: string;
  email?: string;
  phone?: string;
  taxId?: string;
  address?: string;
  currency?: string;
  notes?: string;
};

/** /app/clients/new and /app/clients/<id>/edit (components/clients/ClientForm.tsx). */
export class ClientFormPage {
  readonly createHeading: Locator;
  readonly editHeading: Locator;
  readonly save: Locator;

  constructor(readonly page: Page) {
    this.createHeading = page.getByRole("heading", { name: "New client" });
    this.editHeading = page.getByRole("heading", { name: "Edit client" });
    this.save = page.getByRole("button", { name: "Save client" });
  }

  field(name: keyof ClientFormInput): Locator {
    const tag = name === "address" || name === "notes" ? "textarea" : name === "currency" ? "select" : "input";
    return this.page.locator(`form ${tag}[name="${name}"]`);
  }

  async gotoNew(): Promise<void> {
    await this.page.goto("/app/clients/new");
    await expect(this.createHeading).toBeVisible();
  }

  async gotoEdit(clientId: string): Promise<void> {
    await this.page.goto(`/app/clients/${encodeURIComponent(clientId)}/edit`);
    await expect(this.editHeading).toBeVisible();
  }

  async fill(input: ClientFormInput): Promise<void> {
    for (const [key, value] of Object.entries(input) as Array<[keyof ClientFormInput, string | undefined]>) {
      if (value === undefined) continue;
      if (key === "currency") await this.field(key).selectOption(value);
      else await this.field(key).fill(value);
    }
  }

  /** Click "Save client" and return the POST/PUT /api/clients[/<id>] response. */
  async submit() {
    const response = this.page.waitForResponse(
      (r) => /^\/api\/clients(\/[^/]+)?$/.test(new URL(r.url()).pathname) && ["POST", "PUT"].includes(r.request().method()),
    );
    await this.save.click();
    return response;
  }
}
