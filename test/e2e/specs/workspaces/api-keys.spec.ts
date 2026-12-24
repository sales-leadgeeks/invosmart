// F12 Workspaces: WS-08 workspace API keys (plan .plans/e2e-scenarios.md,
// "F12 Workspaces, RBAC, team operations").
//
// Verified against the code:
// - /app/settings/api renders ApiKeyManager for the active workspace
//   (OWNER/ADMIN only). The create dialog has a read and a write checkbox per
//   resource (invoices and clients read pre-checked); the new token is shown
//   once and the list shows "<prefix>_..." with the scopes.
// - POST /api/workspaces/[id]/api-keys returns the public record with `token`
//   once; GET returns public fields only (no token, no secretHash).
//   Token = `${prefix}_${secret}` with prefix "inv_live_<hex>" (lib/api-keys.ts).
// - DELETE /api/workspaces/[id]/api-keys/[keyId] revokes (soft delete).
// - /api/v1 authenticates the bearer token (lib/api-v1/auth.ts): missing or
//   revoked key -> 401 UNAUTHORIZED; a valid key without the route's scope ->
//   403. HTTPS is not required for localhost.
import type { APIRequestContext } from "@playwright/test";

import { expect, test } from "../../fixtures";
import { uniqueForwardedFor } from "../../support/auth";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

const v1 = (request: APIRequestContext, path: string, token: string) =>
  request.get(path, { headers: { authorization: `Bearer ${token}`, "x-forwarded-for": uniqueForwardedFor() } });

test(
  "WS-08 an owner creates an invoices:read API key in the UI (raw key once, prefix listed); revoking it makes /api/v1 answer 401",
  {
    annotation: covers(
      "/app/settings/api",
      "/api/workspaces/[id]/api-keys",
      "/api/workspaces/[id]/api-keys/[keyId]",
      "/api/v1/invoices",
      "/api/v1/clients",
    ),
  },
  async ({ isolatedUser, _newRequestContext }) => {
    const { page, api, factory } = isolatedUser;
    const org = isolatedUser.user.workspace.organizationId;
    const invoice = await factory.createInvoice({ client: `E2E WS-08 ${Date.now()}` });
    const name = `E2E WS-08 key ${Date.now()}`;

    await page.goto("/app/settings/api");
    await page.getByRole("button", { name: "Create API key" }).click();
    const dialog = page.getByRole("dialog", { name: "Create API key" });
    await dialog.getByLabel("Name").fill(name);
    await expect(dialog.getByRole("group", { name: "Invoices", exact: true }).getByRole("checkbox", { name: "Read" })).toBeChecked();
    await dialog.getByRole("group", { name: "Clients" }).getByRole("checkbox", { name: "Read" }).uncheck();
    const created = page.waitForResponse(
      (r) => new URL(r.url()).pathname === `/api/workspaces/${org}/api-keys` && r.request().method() === "POST",
    );
    await dialog.getByRole("button", { name: "Create API key" }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const body = (await response.json()) as { data: { id: string; prefix: string; scopes: string[]; token: string } };
    const { token } = body.data;
    expect(body.data.scopes).toEqual(["invoices:read"]);
    expect(body.data.prefix).toMatch(/^inv_live_[0-9a-f]+$/);
    expect(token.startsWith(`${body.data.prefix}_`)).toBe(true);

    // Shown once in the UI, with the prefix in the list.
    const shown = page.getByRole("dialog", { name: "Copy the key now" });
    await expect(shown.locator("code")).toHaveText(token);
    await shown.getByRole("button", { name: "Close" }).last().click();
    const row = page.getByRole("listitem").filter({ hasText: name });
    await expect(row).toContainText(`${body.data.prefix}_…`);
    await expect(row).toContainText("invoices:read");

    // After a reload only the prefix remains; the list API never returns the secret.
    await page.reload();
    await expect(page.getByRole("listitem").filter({ hasText: name })).toContainText(`${body.data.prefix}_…`);
    await expect(page.getByText(token)).toHaveCount(0);
    const listed = await api.get(`/api/workspaces/${org}/api-keys`);
    expect(listed.status()).toBe(200);
    const listedText = await listed.text();
    expect(listedText).not.toContain(token);
    expect(listedText).not.toContain("secretHash");
    expect((JSON.parse(listedText) as { data: Array<{ id: string; prefix: string }> }).data.find((k) => k.id === body.data.id)?.prefix).toBe(
      body.data.prefix,
    );

    // The key works for its scope only, in its workspace.
    const anonymous = await _newRequestContext({ cookies: [], origins: [] });
    const ok = await v1(anonymous, "/api/v1/invoices", token);
    expect(ok.status()).toBe(200);
    expect(await ok.text()).toContain(invoice.id);
    expect((await v1(anonymous, "/api/v1/clients", token)).status()).toBe(403);

    // Revoked in the UI, the key stops working at once.
    await row.getByRole("button", { name: `Revoke ${name}` }).click();
    await page.getByRole("alertdialog", { name: "Revoke this key?" }).getByRole("button", { name: "Revoke" }).click();
    await expect(page.getByText("API key revoked")).toBeVisible();
    expect((await v1(anonymous, "/api/v1/invoices", token)).status()).toBe(401);

    const revokedRow = page.getByRole("listitem").filter({ hasText: name });
    await expect(revokedRow.getByText("Revoked", { exact: true })).toBeVisible();
    await expect(revokedRow.getByRole("button")).toHaveCount(0);
  },
);
