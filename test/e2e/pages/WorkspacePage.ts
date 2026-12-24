import { expect, type Locator, type Page, type Response } from "@playwright/test";

/**
 * /app/workspaces (one row per membership, with the active one marked) and
 * /app/workspaces/<id> (members; for owners and admins also open invitations).
 */
export class WorkspacePage {
  readonly listHeading: Locator;
  readonly membersHeading: Locator;
  readonly inviteHeading: Locator;
  readonly inviteEmail: Locator;
  readonly inviteRole: Locator;
  readonly inviteButton: Locator;
  /** The accept link, shown once in a dialog. */
  readonly inviteLink: Locator;

  constructor(readonly page: Page) {
    this.listHeading = page.getByRole("heading", { level: 1, name: "Workspaces" });
    this.membersHeading = page.getByRole("heading", { level: 2, name: "Members" });
    this.inviteHeading = page.getByRole("heading", { level: 2, name: "Open invitations" });
    const dialog = page.getByRole("dialog", { name: "Invite someone" });
    this.inviteEmail = dialog.getByLabel("Email");
    this.inviteRole = dialog.getByLabel("Role");
    this.inviteButton = dialog.getByRole("button", { name: "Create link" });
    this.inviteLink = page.getByRole("dialog", { name: "Send this link" }).locator("code");
  }

  async gotoList(): Promise<void> {
    await this.page.goto("/app/workspaces");
    await expect(this.listHeading).toBeVisible();
  }

  async gotoDetail(organizationId: string, name: string): Promise<void> {
    await this.page.goto(`/app/workspaces/${organizationId}`);
    await expect(this.page.getByRole("heading", { level: 1, name })).toBeVisible();
  }

  /** The list row of one workspace, by its name. */
  card(name: string): Locator {
    return this.page.getByRole("main").getByRole("listitem").filter({ has: this.page.getByRole("heading", { level: 2, name, exact: true }) });
  }

  activeBadge(name: string): Locator {
    return this.card(name).getByText("Active", { exact: true });
  }

  /** Opens another workspace, which leads to its dashboard, and comes back to the list. */
  async switchTo(name: string): Promise<Response> {
    const switched = this.page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/workspaces/switch" && r.request().method() === "POST",
    );
    await this.card(name).getByRole("button", { name: `Open ${name}` }).click();
    const response = await switched;
    await expect(this.page).toHaveURL(/\/app\/dashboard$/);
    await this.gotoList();
    await expect(this.activeBadge(name)).toBeVisible();
    return response;
  }

  /** Detail page: the members list row for an email . */
  member(email: string): Locator {
    return this.membersHeading.locator("xpath=ancestor::section[1]").getByRole("listitem").filter({ hasText: email });
  }

  /** Detail page: the row of an open invitation. */
  invitation(email: string): Locator {
    return this.inviteHeading.locator("xpath=ancestor::section[1]").getByRole("listitem").filter({ hasText: email });
  }

  /** Detail page: invites someone; resolves with the POST response. The link stays on screen. */
  async invite(email: string, role: "MEMBER" | "VIEWER" | "ADMIN" = "MEMBER"): Promise<Response> {
    await this.page.getByRole("button", { name: "Invite someone" }).click();
    await this.inviteEmail.fill(email);
    await this.inviteRole.selectOption(role);
    const created = this.page.waitForResponse(
      (r) => /\/api\/workspaces\/[^/]+\/invitations$/.test(new URL(r.url()).pathname) && r.request().method() === "POST",
    );
    await this.inviteButton.click();
    return created;
  }
}
