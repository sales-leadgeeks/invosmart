// A11Y-01..04: WCAG 2.2 AA. axe checks every main page in both modes, dark on
// a desktop and light on a phone, plus the menus and dialogs; the phone pass
// also checks that no page scrolls sideways. The keyboard paths axe cannot see
// have their own test. Add new pages to the lists here.
import type { Page } from "@playwright/test";

import { expect, test, type IsolatedUser } from "../../fixtures";
import { E2E_APP_URL } from "../../playwright.env";
import { wcagProblems } from "../../support/axe";
import { mintInvoiceShareToken, mintLinkToken } from "../../support/share";
import { THEME_COOKIE } from "../../../../lib/theme/colors";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

const PHONE = { width: 375, height: 740 };
const LOOKS = [
  { mode: "dark", viewport: { width: 1280, height: 800 } },
  { mode: "light", viewport: PHONE },
] as const;

const APP_PAGES = [
  "/app/dashboard",
  "/app/invoices",
  "/app/invoices/new",
  "/app/invoices/import",
  "/app/invoices/templates",
  "/app/invoices/templates/new",
  "/app/invoices/recurring",
  "/app/invoices/recurring/new",
  "/app/quotes",
  "/app/quotes/new",
  "/app/clients",
  "/app/clients/new",
  "/app/clients/import",
  "/app/receipts",
  "/app/receipts/scan",
  "/app/expenses",
  "/app/expenses/new",
  "/app/expenses/categories",
  "/app/reports",
  "/app/reports?report=revenue",
  "/app/reports?report=tax",
  "/app/reports?report=cash-flow",
  "/app/reports?report=profit",
  "/app/insight",
  "/app/ai-invoice",
  "/app/assistant",
  "/app/reminders",
  "/app/notifications",
  "/app/profile",
  "/app/help",
  "/app/workspaces",
  "/app/workspace-invitations/accept",
  "/app/settings/workspace",
  "/app/settings/branding",
  "/app/settings/theme",
  "/app/settings/language",
  "/app/settings/webhooks",
  "/app/settings/api",
];

/** Checks the page that is open, and keeps going so one run lists everything. */
const checkPage = async (page: Page, name: string) => {
  await expect(page.getByRole("heading", { level: 1 }).first(), name).toBeVisible();
  expect.soft(await wcagProblems(page), name).toEqual([]);
  const { width } = page.viewportSize()!;
  expect.soft(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, window.innerWidth)), `${name}: page width`).toBeLessThanOrEqual(width);
};

/** One of everything, with names long enough to test wrapping. */
const fillWorkspace = async ({ api, factory, user }: IsolatedUser) => {
  const client = await factory.createClient({ name: "PT Sumber Makmur Sejahtera Abadi" });
  const about = { client: client.name, clientId: client.id };
  const [draft, sent, paid] = [
    await factory.createInvoice(about),
    await factory.createInvoice({ ...about, status: "SENT", dueAt: new Date(Date.now() - 86_400_000) }),
    await factory.createInvoice({ ...about, status: "PAID" }),
  ];
  const template = await factory.createTemplate({ invoiceId: draft.id });
  const today = new Date().toISOString().slice(0, 10);
  const items = [{ name: "Retainer", qty: 1, price: 2_500_000 }];
  const create = async (path: string, data: Record<string, unknown>) => {
    const response = await api.post(path, { data: { ...about, currency: "IDR", items, taxes: [], ...data } });
    expect(response.status(), path).toBe(201);
    return ((await response.json()) as { data: { id: string } }).data.id;
  };
  const quote = await create("/api/quotes", { issuedOn: today });
  expect((await api.patch(`/api/quotes/${quote}/status`, { data: { status: "SENT" } })).status()).toBe(200);
  const recurring = await create("/api/invoices/recurring", { frequency: "monthly", startOn: new Date(Date.now() + 86_400_000 * 2).toISOString().slice(0, 10), dueInDays: 14 });
  return {
    app: [
      `/app/invoices/${draft.id}`,
      `/app/invoices/${draft.id}/edit`,
      `/app/invoices/${sent.id}`,
      `/app/invoices/${paid.id}`,
      `/app/invoices/templates/${template.id}`,
      `/app/invoices/recurring/${recurring}`,
      `/app/quotes/${quote}`,
      `/app/clients/${client.id}`,
      `/app/clients/${client.id}/edit`,
      `/app/workspaces/${user.workspace.organizationId}`,
      "/app/invoices/does-not-exist",
    ],
    shared: [
      `/share/${sent.id}?token=${mintInvoiceShareToken(sent.id)}`,
      `/share/quotes/${quote}?token=${mintLinkToken("quote", quote)}`,
      `/share/clients/${client.id}?token=${mintLinkToken("portal", client.id)}`,
      `/share/${sent.id}?token=wrong`,
    ],
    client,
    sent,
  };
};

for (const { mode, viewport } of LOOKS) {
  test(
    `A11Y-01 no page of the app has WCAG 2.2 AA problems (${mode}, ${viewport.width} px)`,
    { annotation: covers(...APP_PAGES.map((path) => path.split("?")[0]), "/app/invoices/[id]", "/app/quotes/[id]", "/app/clients/[id]", "/app/workspaces/[id]") },
    async ({ isolatedUser }) => {
      test.setTimeout(300_000);
      const { page, api } = isolatedUser;
      const { app } = await fillWorkspace(isolatedUser);
      expect((await api.put("/api/user/theme", { data: { themeMode: mode } })).status()).toBe(200);
      await page.setViewportSize(viewport);
      for (const path of [...APP_PAGES, ...app]) {
        await page.goto(path);
        await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
        await checkPage(page, path);
      }
    },
  );

  test(
    `A11Y-02 no public, sign-in or shared page has WCAG 2.2 AA problems (${mode}, ${viewport.width} px)`,
    { annotation: covers("/", "/privacy", "/terms", "/auth/login", "/auth/register", "/auth/forgot", "/auth/reset", "/auth/verify", "/share/[id]", "/share/quotes/[id]", "/share/clients/[id]", "/receipts/[id]/verify") },
    async ({ isolatedUser, browser }) => {
      test.slow();
      const { shared } = await fillWorkspace(isolatedUser);
      const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport, reducedMotion: "reduce" });
      const page = await context.newPage();
      await context.addCookies([{ name: THEME_COOKIE, value: mode, url: E2E_APP_URL }]);
      const pages = ["/", "/privacy", "/terms", "/auth/login", "/auth/register", "/auth/forgot", "/auth/reset", "/auth/verify", "/receipts/none/verify", "/does-not-exist"];
      for (const path of [...pages, ...shared]) {
        await page.goto(path);
        await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
        await checkPage(page, path);
      }
      await context.close();
    },
  );

  test(`A11Y-03 menus and dialogs have no WCAG 2.2 AA problems (${mode}, ${viewport.width} px)`, async ({ isolatedUser }) => {
    test.slow();
    const { page, api } = isolatedUser;
    const { client, sent } = await fillWorkspace(isolatedUser);
    expect((await api.put("/api/user/theme", { data: { themeMode: mode } })).status()).toBe(200);
    await page.setViewportSize(viewport);

    await page.goto(`/app/invoices/${sent.id}`);
    await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
    for (const name of ["Switch workspace", "Account menu", /notifications/i, "More actions"]) {
      const trigger = page.getByRole("button", { name });
      await trigger.click();
      await expect(trigger).toHaveAttribute("aria-expanded", "true");
      expect.soft(await wcagProblems(page), String(name)).toEqual([]);
      await page.keyboard.press("Escape");
    }
    for (const name of ["Record payment", "Send by email", "Take payment"]) {
      await page.getByRole("button", { name }).click();
      const dialog = page.getByRole("dialog").filter({ visible: true });
      await expect(dialog).toBeVisible();
      expect.soft(await wcagProblems(page), name).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }

    await page.goto("/app/invoices/new");
    await page.getByRole("combobox", { name: "Client" }).fill(client.name.slice(0, 5));
    await expect(page.getByRole("option", { name: new RegExp(client.name) })).toBeVisible();
    expect.soft(await wcagProblems(page), "client suggestions").toEqual([]);
    await page.getByRole("button", { name: "Issue invoice" }).click();
    expect.soft(await wcagProblems(page), "form errors").toEqual([]);

    if (viewport === PHONE) {
      await page.goto("/app/invoices");
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "Main navigation" })).toBeVisible();
      expect.soft(await wcagProblems(page), "main menu").toEqual([]);
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Filters" }).click();
      expect.soft(await wcagProblems(page), "filters").toEqual([]);
    }
  });
}

test(
  "A11Y-04 the app works with the keyboard: skip link, visible focus, dialogs that keep and return it",
  { annotation: covers("/app/invoices/[id]", "/app/dashboard") },
  async ({ isolatedUser }) => {
    const { page, factory } = isolatedUser;
    const invoice = await factory.createInvoice({ status: "SENT" });
    const focused = page.locator(":focus");
    const outline = () => focused.evaluate((element) => Number.parseFloat(getComputedStyle(element).outlineWidth));

    await page.goto("/app/dashboard");
    await page.keyboard.press("Tab");
    await expect(focused).toHaveText("Skip to content");
    await expect(focused).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main")).toBeFocused();
    // Every stop on the page shows where it is.
    const stops: number[] = [];
    for (await page.keyboard.press("Tab"); (await focused.count()) > 0; await page.keyboard.press("Tab")) stops.push(await outline());
    expect(stops.length).toBeGreaterThan(5);
    expect(Math.min(...stops)).toBeGreaterThanOrEqual(2);

    await page.goto(`/app/invoices/${invoice.id}`);
    const trigger = page.getByRole("button", { name: "Record payment" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Record payment" });
    await expect(dialog).toBeVisible();
    for (let stop = 0; stop < 12; stop += 1) {
      await page.keyboard.press("Tab");
      // The page behind is inert; focus may only leave to the browser itself.
      expect(await page.evaluate(() => document.activeElement === document.body || Boolean(document.activeElement?.closest("dialog")))).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    const menu = page.getByRole("button", { name: "Account menu" });
    await menu.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(focused).toHaveText("Account");
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
  },
);

test(
  "A11Y-05 the menu never locks or moves the page, and the bars of a phone never cover the focus",
  { annotation: covers("/app/invoices", "/app/profile", "/app/settings/workspace") },
  async ({ isolatedUser }) => {
    const { page } = isolatedUser;
    await page.setViewportSize({ width: 820, height: 1180 });
    await page.goto("/app/invoices");
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Main navigation" })).toBeVisible();
    // Turned to landscape, the menu is beside the page. A dialog without a face would still block it.
    await page.setViewportSize({ width: 1180, height: 820 });
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await page.getByRole("link", { name: "Quotes", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/quotes$/);

    // The menu scrolls to its current entry. The page has to stay where it is, or a press lands beside its button.
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.goto("/app/profile");
    await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Account" })).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/app/settings/workspace");
    const covered: string[] = [];
    for (let stop = 0; stop < 40; stop += 1) {
      await page.keyboard.press("Tab");
      const name = await page.evaluate(() => {
        const element = document.activeElement;
        const bar = [...document.querySelectorAll("nav")].find((nav) => getComputedStyle(nav).position === "fixed");
        if (!element || element === document.body || !bar || bar.contains(element)) return null;
        return element.getBoundingClientRect().top >= bar.getBoundingClientRect().top ? element.outerHTML.slice(0, 80) : null;
      });
      if (name) covered.push(name);
    }
    expect(covered).toEqual([]);
  },
);
