import { expect, type Locator, type Page } from "@playwright/test";

/** /auth/login (app/auth/login/LoginForm.tsx), in English. */
export class LoginPage {
  readonly heading: Locator;
  readonly email: Locator;
  readonly password: Locator;
  readonly submit: Locator;
  readonly googleButton: Locator;
  /** The error notice; Next's route announcer also has role=alert, so it is excluded. */
  readonly formError: Locator;
  /** The notice above the form, e.g. after registering. */
  readonly formSuccess: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole("heading", { name: "Sign in" });
    this.email = page.getByLabel("Email");
    this.password = page.getByLabel("Password", { exact: true });
    this.submit = page.getByRole("button", { name: "Sign in", exact: true });
    this.googleButton = page.getByRole("button", { name: "Continue with Google" });
    this.formError = page.locator('[role="alert"]:not(#__next-route-announcer__)');
    this.formSuccess = page.getByRole("status").filter({ hasText: /\S/ });
  }

  async goto(query = ""): Promise<void> {
    await this.page.goto(`/auth/login${query}`);
    await expect(this.heading).toBeVisible();
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.email.fill(email);
    await this.password.fill(password);
    await this.submit.click();
  }
}
