// ASST-01..02: the assistant page against a scripted model. What the model may
// ask for is covered in test/integration/db/assistant.test.ts.
import { expect, test } from "../../fixtures";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));
const COMPLETIONS = "/openai/v1/chat/completions";

test(
  "ASST-01 a question is answered, and a prepared invoice exists only after it was confirmed",
  { annotation: covers("/app/assistant", "/api/assistant", "/api/assistant/actions/[id]") },
  async ({ isolatedUser, stub }) => {
    const { page, api } = isolatedUser;
    const drafts = async () => ((await (await api.get("/api/invoices")).json()) as { data: Array<{ id: string; client: string; status: string }> }).data;

    await page.goto("/app/assistant");
    await stub.force({ target: COMPLETIONS, content: { tool: "get_receivables", args: {} } });
    await stub.force({ target: COMPLETIONS, content: { answer: "Nobody owes you anything. <img src=x>" } });
    await page.getByRole("button", { name: "Which clients are late with payments?" }).click();
    // Shown as written: an answer is text, never markup.
    await expect(page.getByText("Nobody owes you anything. <img src=x>")).toBeVisible();

    await stub.force({ target: COMPLETIONS, content: { tool: "create_invoice_draft", args: { client: "Toko Baru", items: [{ name: "Logo", qty: 1, price: 1_000_000 }] } } });
    const box = page.getByRole("textbox", { name: "Your message" });
    await box.fill("Invoice Toko Baru 1 million for a logo");
    await box.press("Enter");
    await expect(page.getByRole("heading", { name: "New draft invoice" })).toBeVisible();
    await expect(page.getByText(/Rp\s1\.110\.000/)).toBeVisible();
    expect(await drafts()).toEqual([]);

    await page.getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByText("Done", { exact: true })).toBeVisible();
    expect(await drafts()).toMatchObject([{ client: "Toko Baru", status: "DRAFT" }]);
    await page.getByRole("link", { name: "Open", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/app/invoices/${(await drafts())[0].id}$`));

    // The conversation is there again, and can be erased.
    await page.goto("/app/assistant");
    await expect(page.getByText("Invoice Toko Baru 1 million for a logo")).toBeVisible();
    await page.getByRole("button", { name: "Clear conversation" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Clear conversation" }).click();
    await expect(page.getByRole("heading", { name: "What would you like to know?" })).toBeVisible();
    await page.reload();
    await expect(page.getByText("Invoice Toko Baru 1 million for a logo")).toHaveCount(0);
  },
);

test("ASST-02 when the provider fails the question stays in the box, and a viewer is not offered changes", { annotation: covers("/app/assistant") }, async ({ persona, stub }) => {
  const { page } = await persona("viewer");
  await page.goto("/app/assistant");
  await expect(page.getByRole("button", { name: "Which clients are late with payments?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Prepare an invoice" })).toHaveCount(0);

  await stub.force({ target: COMPLETIONS, status: 500 });
  await page.getByRole("textbox", { name: "Your message" }).fill("How much did I earn?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "did not answer" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Your message" })).toHaveValue("How much did I earn?");
});
