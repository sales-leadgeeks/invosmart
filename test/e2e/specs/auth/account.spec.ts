// ACC-01..07: confirming the address, forgotten passwords, and the account page.
// Rules and edge cases (expiry, races, taken addresses, limits) are covered in
// test/integration/db/account.test.ts; these are the flows a person goes through.
import type { APIRequestContext, Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import { LoginPage } from "../../pages/LoginPage";
import { registerUser, uniqueEmail } from "../../support/api-factories";
import { getSessionUser, loginViaCredentialsApi } from "../../support/auth";
import { emailedLink } from "../../support/mailbox";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

const NEXT_PASSWORD = "a second long password";
const anonymous = { cookies: [], origins: [] };

/** The app and the emails use the same origin, so only the path matters. */
const open = (page: Page, link: string) => page.goto(new URL(link).pathname + new URL(link).search);

const expectSignedOut = async (request: APIRequestContext) => {
  expect(await getSessionUser(request)).toBeNull();
  expect((await request.get("/api/invoices")).status()).toBe(401);
};

test.describe("account: signed out", () => {
  test.use({ storageState: anonymous });

  test(
    "ACC-01 a new account sees the banner until it opens the emailed link; the link works once",
    { tag: "@smoke", annotation: covers("/auth/verify", "/api/account/email/confirm", "/app/dashboard") },
    async ({ page }) => {
      const user = await registerUser(page.request);
      const login = new LoginPage(page);
      await login.goto();
      await login.signIn(user.email, user.password);
      await expect(page).toHaveURL(/\/app\/dashboard$/);
      const banner = page.getByText("Confirm your email address to send invoices by email.");
      await expect(banner).toBeVisible();

      const link = await emailedLink(page.request, user.email, "/auth/verify");
      await open(page, link);
      await page.getByRole("button", { name: "Confirm address" }).click();
      await expect(page.getByRole("heading", { name: "Your address is confirmed" })).toBeVisible();
      await page.getByRole("link", { name: "Open InvoSmart" }).click();
      await expect(page).toHaveURL(/\/app\/dashboard$/);
      await expect(banner).toHaveCount(0);

      await open(page, link);
      await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
    },
  );

  test(
    "ACC-02 a forgotten password is reset by email and ends the sessions that were open",
    {
      tag: "@smoke",
      annotation: covers("/auth/forgot", "/auth/reset", "/auth/login", "/api/account/password/forgot", "/api/account/password/reset"),
    },
    async ({ page, newApiUser }) => {
      const { user, api } = await newApiUser("acc02");
      expect(await getSessionUser(api.request)).not.toBeNull();

      const login = new LoginPage(page);
      await login.goto();
      await page.getByRole("link", { name: "Forgot your password?" }).click();
      await expect(page).toHaveURL(/\/auth\/forgot$/);
      await page.getByLabel("Email").fill(user.email);
      await page.getByRole("button", { name: "Send the link" }).click();
      await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();

      await open(page, await emailedLink(page.request, user.email, "/auth/reset"));
      await page.getByLabel("New password").fill("short");
      await page.getByRole("button", { name: "Save password" }).click();
      await expect(page.getByText("Use at least 10 characters")).toBeVisible();
      await page.getByLabel("New password").fill(NEXT_PASSWORD);
      await page.getByRole("button", { name: "Save password" }).click();
      await expect(page).toHaveURL(/\/auth\/login\?notice=password-changed$/);
      await expect(login.formSuccess).toContainText("Your password was changed");
      await expectSignedOut(api.request);

      await login.signIn(user.email, user.password);
      await expect(login.formError).toHaveText("The email or password is not correct.");
      await login.signIn(user.email, NEXT_PASSWORD);
      await expect(page).toHaveURL(/\/app\/dashboard$/);
    },
  );

  test("ACC-03 account pages are not indexed and send no referrer", { annotation: covers("/auth/login", "/auth/register", "/auth/forgot") }, async ({ page }) => {
    for (const path of ["/auth/login", "/auth/register", "/auth/forgot", "/auth/reset", "/auth/verify"]) {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]'), path).toHaveAttribute("content", "noindex, nofollow");
      await expect(page.locator('meta[name="referrer"]'), path).toHaveAttribute("content", "no-referrer");
    }
  });

  test(
    "ACC-04 sign-in works with the keyboard alone and returns to the page that asked for it",
    { annotation: covers("/auth/login", "/app/profile") },
    async ({ page }) => {
      const user = await registerUser(page.request);
      await page.goto("/app/profile");
      await expect(page).toHaveURL((url) => url.pathname === "/auth/login");
      await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled();
      await page.getByLabel("Email").focus();
      await page.keyboard.type(user.email);
      await page.keyboard.press("Tab");
      await page.keyboard.type(user.password);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL((url) => url.pathname === "/app/profile");
      await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
    },
  );
});

test.describe("account: signed in", () => {
  test(
    "ACC-05 changing the password asks for the current one and signs out every device",
    { annotation: covers("/app/profile", "/api/account/password") },
    async ({ isolatedUser }) => {
      const { page, api, user } = isolatedUser;
      await page.goto("/app/profile");
      await page.getByLabel("Current password").fill("not my password");
      await page.getByLabel("New password").fill(NEXT_PASSWORD);
      await page.getByRole("button", { name: "Change password" }).click();
      await expect(page.getByLabel("Current password")).toHaveAccessibleDescription("This is not your current password.");
      expect(await getSessionUser(api.request)).not.toBeNull();

      await page.getByLabel("Current password").fill(user.password);
      await page.getByRole("button", { name: "Change password" }).click();
      await expect(page).toHaveURL(/\/auth\/login\?notice=password-changed$/);
      await expectSignedOut(api.request);
      await expectSignedOut(page.request);
      await loginViaCredentialsApi(api.request, { email: user.email, password: NEXT_PASSWORD });
    },
  );

  test(
    "ACC-06 the address changes after opening the link sent to the new one",
    { annotation: covers("/app/profile", "/api/account/email", "/auth/verify", "/api/account/email/confirm") },
    async ({ isolatedUser }) => {
      const { page, user } = isolatedUser;
      const next = uniqueEmail("acc06-next");
      await page.goto("/app/profile");
      await page.getByRole("button", { name: "Change address" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("New email address").fill(next);
      await dialog.getByLabel("Current password").fill(user.password);
      await dialog.getByRole("button", { name: "Send the link" }).click();
      await expect(dialog).toHaveCount(0);
      expect((await getSessionUser(page.request))?.email).toBe(user.email);

      await open(page, await emailedLink(page.request, next, "/auth/verify"));
      await page.getByRole("button", { name: "Confirm address" }).click();
      await expect(page.getByRole("heading", { name: "Your address is confirmed" })).toBeVisible();
      expect(await getSessionUser(page.request)).toMatchObject({ email: next, emailVerified: true });
    },
  );

  test(
    "ACC-07 signing out everywhere ends other sessions at once, and the page lists the last sign-ins",
    { annotation: covers("/app/profile", "/api/account/sessions") },
    async ({ isolatedUser }) => {
      const { page, api } = isolatedUser;
      await page.goto("/app/profile");
      await expect(page.getByRole("region", { name: "Recent sign-ins" }).getByRole("row")).toHaveCount(2);
      await page.getByRole("button", { name: "Sign out everywhere" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Sign out everywhere" }).click();
      await expect(page).toHaveURL(/\/auth\/login\?notice=signed-out$/);
      await expectSignedOut(api.request);
    },
  );
});
