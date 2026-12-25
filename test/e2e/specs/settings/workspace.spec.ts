// SET-07..09: workspace settings and taxes, and handing over or closing a workspace. Roles, validation and what happens
// to existing invoices are in test/integration/db/workspace-settings.test.ts.
import { expect, test } from "../../fixtures";
import { InvoiceFormPage } from "../../pages/InvoiceFormPage";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

test(
  "SET-07 business details and a second tax reach the next invoice",
  {
    annotation: covers(
      "/app/settings/workspace",
      "/api/workspaces/[id]",
      "/api/workspaces/[id]/tax-rates",
      "/api/workspaces/[id]/tax-rates/[rateId]",
      "/app/invoices/new",
    ),
  },
  async ({ isolatedUser }) => {
    const { page, api, user } = isolatedUser;
    await page.goto("/app/settings/workspace");
    await expect(page.getByText(/^PPN\s*11%$/)).toBeVisible();

    await page.getByLabel("Time zone").selectOption("Asia/Makassar");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Workspace settings saved", { exact: true })).toBeVisible();
    await page.getByLabel("Address").fill("Jl. Merdeka 1\nJakarta");
    await page.getByRole("button", { name: "Save business details" }).click();
    await expect.poll(async () => (await (await api.get(`/api/workspaces/${user.workspace.organizationId}`)).json()).data.address).toBeTruthy();
    const { data } = await (await api.get(`/api/workspaces/${user.workspace.organizationId}`)).json();
    expect(data).toMatchObject({ address: "Jl. Merdeka 1\nJakarta", timeZone: "Asia/Makassar" });

    await page.getByLabel("Tax name").fill("Service");
    await page.getByLabel("Rate (%)").fill("5");
    await page.getByLabel("Default for new invoices").last().check();
    await page.getByRole("button", { name: "Add tax" }).click();
    await expect(page.getByText(/^Service\s*5%$/)).toBeVisible();

    const form = new InvoiceFormPage(page);
    await form.goto();
    await expect(page.getByLabel("PPN 11%")).toBeChecked();
    await expect(page.getByLabel("Service 5%")).toBeChecked();

    await page.goto("/app/settings/workspace");
    await page.getByRole("button", { name: /Archive/ }).last().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Archive" }).click();
    await expect(page.getByText(/^Service\s*5%$/)).toHaveCount(0);
  },
);

test(
  "SET-09 the owner exports the workspace, hands it over and gets it back, then closes it",
  { annotation: covers("/app/settings/workspace", "/api/workspaces/[id]/export", "/api/workspaces/[id]/owner", "/api/workspaces/[id]") },
  async ({ isolatedUser, newApiUser }) => {
    const { page, api, factory, user } = isolatedUser;
    const id = user.workspace.organizationId;
    const colleague = await newApiUser("set09");
    const { token } = await factory.inviteMember(id, { email: colleague.user.email, role: "MEMBER" });
    await colleague.factory.acceptInvitation(token);

    await page.goto("/app/settings/workspace");
    await expect(page.getByRole("link", { name: "Download Excel file" })).toHaveAttribute("href", `/api/workspaces/${id}/export`);
    const file = await api.get(`/api/workspaces/${id}/export`);
    expect(file.headers()["content-disposition"]).toContain(".xlsx");

    await page.getByRole("button", { name: "Transfer ownership" }).click();
    const transfer = page.getByRole("dialog", { name: "Transfer ownership" });
    await transfer.getByLabel("Your password").fill(user.password);
    await transfer.getByRole("button", { name: "Transfer ownership" }).click();
    await expect(page.getByText("The workspace has a new owner")).toBeVisible();
    // An admin now: the settings stay, what only an owner can do is gone.
    await expect(page.getByRole("button", { name: "Close workspace" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save business details" })).toBeVisible();

    const members = (await (await colleague.api.get(`/api/workspaces/${id}/members`)).json()) as { data: Array<{ id: string; role: string }> };
    const previous = members.data.find(({ role }) => role === "ADMIN")!;
    expect((await colleague.api.put(`/api/workspaces/${id}/owner`, { data: { membershipId: previous.id, confirm: colleague.user.password } })).status()).toBe(200);

    await page.reload();
    await page.getByRole("button", { name: "Close workspace" }).click();
    const close = page.getByRole("dialog", { name: /^Close / });
    await close.getByLabel("Your password").fill(user.password);
    await close.getByRole("button", { name: "Close workspace" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    expect((await api.get(`/api/workspaces/${id}`)).status()).toBe(404);
    expect((await colleague.api.get(`/api/workspaces/${id}`)).status()).toBe(404);
  },
);

test("SET-08 a member sees why the settings are closed", { annotation: covers("/app/settings/workspace") }, async ({ persona }) => {
  const { page } = await persona("member");
  await page.goto("/app/settings/workspace");
  await expect(page.getByText("Only owners and admins can change workspace settings.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
});
