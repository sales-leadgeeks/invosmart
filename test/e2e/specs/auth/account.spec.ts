// ACC-01..10: confirming the address, forgotten passwords, two-factor, the
// account page, and deleting the account.
// Rules and edge cases (expiry, races, taken addresses, limits) are covered in
// test/integration/db/account.test.ts and two-factor.test.ts; these are the flows a person goes through.
import type { APIRequestContext, Page } from "@playwright/test";

import { codeAt, fromBase32, stepAt } from "../../../../lib/auth/totp";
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

test.describe("in Indonesian", () => {
  test.use({ storageState: anonymous, locale: "id-ID" });

  test("ACC-11 someone who registers in Indonesian keeps that language after signing in", { annotation: covers("/auth/register", "/auth/login", "/app/dashboard", "/api/user/locale") }, async ({ page }) => {
    const [email, password] = [uniqueEmail("acc11"), "satu kata sandi panjang"];
    await page.goto("/auth/register");
    await page.getByLabel("Nama Anda").fill("Sari Dewi");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Kata sandi", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Buat akun", exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/login/);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Kata sandi", { exact: true }).fill(password);
    const saved = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/user/locale");
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    expect(await (await saved).json()).toEqual({ data: { locale: "id" } });
    await expect(page.getByRole("heading", { level: 1, name: "Siapa yang belum bayar" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "id");
    expect((await page.context().cookies()).find(({ name }) => name === "invosmart.locale")?.value).toBe("id");
  });
});

test(
  "ACC-10 a person downloads their data and deletes the account, which signs out and frees the address",
  { annotation: covers("/app/profile", "/api/account", "/api/account/export", "/auth/login") },
  async ({ isolatedUser }) => {
    const { page, user } = isolatedUser;
    await page.goto("/app/profile");
    await expect(page.getByRole("link", { name: "Download my data" })).toHaveAttribute("href", "/api/account/export");
    const data = await (await page.request.get("/api/account/export")).json();
    expect(data).toMatchObject({ profile: { email: user.email }, workspaces: [{ id: user.workspace.organizationId, role: "OWNER" }] });

    await page.getByRole("button", { name: "Delete account" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete your account?" });
    await dialog.getByLabel("Your password").fill("not the password");
    await dialog.getByRole("button", { name: "Delete account" }).click();
    await expect(dialog.getByText("This is not your current password.")).toBeVisible();
    await dialog.getByLabel("Your password").fill(user.password);
    await dialog.getByRole("button", { name: "Delete account" }).click();
    await expect(page.getByText("Your account was deleted.")).toBeVisible();
    await expectSignedOut(page.request);

    const login = new LoginPage(page);
    await login.signIn(user.email, user.password);
    await expect(page.getByText("The email or password is not correct.")).toBeVisible();
  },
);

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

  test("ACC-03 pages behind emailed links are not indexed, and no account page sends a referrer", { annotation: covers("/auth/login", "/auth/register", "/auth/forgot") }, async ({ page }) => {
    for (const path of ["/auth/login", "/auth/register", "/auth/forgot", "/auth/reset", "/auth/verify"]) {
      await page.goto(path);
      const isEntry = ["/auth/login", "/auth/register"].includes(path);
      await expect(page.locator('meta[name="robots"]'), path).toHaveAttribute("content", isEntry ? "index, follow" : "noindex, nofollow");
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

  test(
    "ACC-08 two-factor: set up with the app, sign in with a code and with a recovery code, turn it off",
    {
      tag: "@smoke",
      annotation: covers("/app/profile", "/auth/login", "/api/account/two-factor", "/api/account/two-factor/recovery-codes"),
    },
    async ({ isolatedUser }) => {
      const { page, user } = isolatedUser;
      const login = new LoginPage(page);
      const dialog = page.getByRole("dialog");
      const confirmPassword = async (button: string) => {
        await dialog.getByLabel("Current password").fill(user.password);
        await dialog.getByRole("button", { name: button }).click();
      };
      const signOut = async () => {
        await page.getByRole("button", { name: "Account menu" }).click();
        await page.getByRole("button", { name: "Sign out", exact: true }).click();
        await expect(login.heading).toBeVisible();
      };

      await page.goto("/app/profile");
      await page.getByRole("button", { name: "Set up two-factor" }).click();
      await confirmPassword("Continue");
      await expect(dialog.getByRole("img", { name: "QR code for the authenticator app" })).toBeVisible();
      const secret = (await dialog.locator("p.font-mono").innerText()).replace(/\s/g, "");
      const code = (stepsAhead = 0) => codeAt(fromBase32(secret), stepAt(Date.now()) + stepsAhead);
      await dialog.getByLabel("6-digit code").fill(code());
      await dialog.getByRole("button", { name: "Turn on" }).click();
      await expect(dialog.getByRole("heading", { name: "Save your recovery codes" })).toBeVisible();
      const recoveryCodes = await dialog.getByRole("listitem").allInnerTexts();
      expect(recoveryCodes).toHaveLength(10);
      await dialog.getByRole("button", { name: "I saved the codes" }).click();
      await expect(page.getByText("Recovery codes left: 10")).toBeVisible();

      await signOut();
      await login.signIn(user.email, user.password);
      await expect(page.getByRole("heading", { name: "Enter your code" })).toBeVisible();
      await page.getByLabel("Code", { exact: true }).fill("000000");
      await login.submit.click();
      await expect(login.formError).toContainText("This code is not correct or was already used.");
      // The current code turned two-factor on and is used up; the next one is already accepted.
      await page.getByLabel("Code", { exact: true }).fill(code(1));
      await login.submit.click();
      await expect(page).toHaveURL(/\/app\/dashboard$/);

      await signOut();
      await login.signIn(user.email, user.password);
      await page.getByRole("button", { name: "Use a recovery code" }).click();
      await page.getByLabel("Recovery code").fill(recoveryCodes[0]);
      await login.submit.click();
      await expect(page).toHaveURL(/\/app\/dashboard$/);

      await page.goto("/app/profile");
      await expect(page.getByText("Recovery codes left: 9")).toBeVisible();
      await page.getByRole("button", { name: "New recovery codes" }).click();
      await confirmPassword("Continue");
      await expect(dialog.getByRole("listitem")).toHaveCount(10);
      await dialog.getByRole("button", { name: "I saved the codes" }).click();
      await page.getByRole("button", { name: "Turn off", exact: true }).click();
      await confirmPassword("Turn off");
      await expect(page.getByRole("button", { name: "Set up two-factor" })).toBeVisible();
    },
  );

  test(
    "ACC-09 ten wrong passwords pause sign-in for that browser with a clear message",
    { annotation: covers("/auth/login") },
    async ({ newApiUser, _newBrowserContext }) => {
      const { user } = await newApiUser("acc09");
      const page = await (await _newBrowserContext(anonymous)).newPage();
      for (let attempt = 0; attempt < 10; attempt += 1) {
        await expect(loginViaCredentialsApi(page.request, { email: user.email, password: "wrong password" }, "10.200.0.9")).rejects.toThrow(/CredentialsSignin/);
      }
      await expect(loginViaCredentialsApi(page.request, user, "10.200.0.9")).rejects.toThrow(/TooManyAttempts/);
      await page.goto("/auth/login?error=TooManyAttempts");
      await expect(new LoginPage(page).formError).toHaveText("Too many attempts. Wait 15 minutes, then try again.");
      // Another address is not affected.
      await loginViaCredentialsApi(page.request, user);
    },
  );
});
