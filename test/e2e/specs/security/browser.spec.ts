// F2 Security boundaries in the browser: SEC-01, SEC-05, SEC-08, SEC-13
// (plan .plans/e2e-scenarios.md, "F2 Security boundaries").
//
// Verified against the code:
// - app/app/clients/new/ClientFormClient.tsx posts with csrfFetch
//   (lib/security/csrf-client.ts), which echoes the CSRF cookie in x-csrf-token.
// - app/app/invoices/[id]/page.tsx loads through getInvoiceForCurrentUser
//   (lib/invoices/get-invoice.ts, same workspace-scoped lookup as
//   GET /api/invoices/<id>) and calls notFound() when it is not found.
// - InvoiceDetailClient renders "Pay Now" for SENT/UNPAID/OVERDUE and always
//   loads Midtrans snap.js from getSnapScriptUrl() (sandbox host for SB-Mid keys);
//   the guards fixture serves it from the stub and records the request.
// - /devtools/perf is a platform-admin page (requirePlatformAdminPage): only
//   ids in ADMIN_USER_IDS, i.e. the pre-seeded platformAdmin persona
//   (E2E_PLATFORM_ADMIN_ID). Before fix/admin-access-by-user-id this spec
//   relied on ADMIN_EMAILS, which the app now ignores.
import { expect, test, type Guards } from "../../fixtures";
import { E2E_CSRF_COOKIE, CSRF_HEADER_NAME } from "../../support/auth";
import { uniqueEmail } from "../../support/api-factories";
import { invoiceHeading } from "../../support/ui";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

test(
  "SEC-01 creating a client through the UI sends x-csrf-token equal to the CSRF cookie and succeeds",
  { tag: "@smoke", annotation: covers("/app/clients/new", "/api/clients") },
  async ({ isolatedUser }) => {
    const { page, context } = isolatedUser;
    await page.goto("/app/clients/new");
    await expect(page.getByRole("heading", { name: "New client" })).toBeVisible();

    const name = `E2E SEC-01 ${Date.now()}`;
    await page.locator('input[name="name"]').fill(name);
    await page.locator('input[name="email"]').fill(uniqueEmail("sec01"));

    const createRequest = page.waitForRequest(
      (request) => new URL(request.url()).pathname === "/api/clients" && request.method() === "POST",
    );
    await page.getByRole("button", { name: "Save client" }).click();
    const request = await createRequest;
    const response = await request.response();
    expect(response?.status()).toBe(201);

    const cookie = (await context.cookies()).find((entry) => entry.name === E2E_CSRF_COOKIE);
    expect(cookie?.value, `${E2E_CSRF_COOKIE} cookie`).toBeTruthy();
    expect(await request.headerValue(CSRF_HEADER_NAME)).toBe(cookie!.value);

    await expect(page).toHaveURL(/\/app\/clients\/(?!new)[^/]+$/);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  },
);

test(
  "SEC-05 user B gets 404 for user A's invoice page and API",
  { annotation: covers("/app/invoices/[id]", "/api/invoices/[id]") },
  async ({ isolatedUser, newApiUser }) => {
    const owner = await newApiUser("sec05-a");
    const invoice = await owner.factory.createInvoice({ status: "SENT" });

    const { page, api } = isolatedUser;
    expect((await api.get(`/api/invoices/${invoice.id}`)).status()).toBe(404);

    const response = await page.goto(`/app/invoices/${invoice.id}`);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    await expect(invoiceHeading(page, invoice.number)).toHaveCount(0);
    await expect(page.getByText(invoice.number)).toHaveCount(0);

    // Control: the owner still reads it.
    expect((await owner.api.get(`/api/invoices/${invoice.id}`)).status()).toBe(200);
  },
);

test.describe("SEC-08 no CSP violation and no page error per page", () => {
  const expectClean = async (guards: Guards) => {
    expect(guards.cspViolations, "securitypolicyviolation events").toEqual([]);
    expect(guards.pageErrors.map((error) => error.message), "pageerror events").toEqual([]);
  };

  // Static mirror of the computed covers() argument below for scripts/e2e-coverage-check.mjs; keep in sync.
  // @covers: /, /auth/login, /app/dashboard, /app/admin/experiments
  const pages = [
    { path: "/", heading: "Send the invoice. InvoSmart does the reminding." },
    { path: "/auth/login", heading: "Sign in" },
    { path: "/app/dashboard", heading: /^Hello, / },
    { path: "/app/admin/experiments", heading: "Mulai Eksperimen" },
  ] as const;

  for (const { path, heading } of pages) {
    test(`SEC-08 ${path}`, { annotation: covers(path) }, async ({ isolatedUser, guards }) => {
      const { page } = isolatedUser;
      await page.goto(path, { waitUntil: "load" });
      await expect(page).toHaveURL((url) => url.pathname === path);
      await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
      await expectClean(guards);
    });
  }

  // @covers: /app/invoices, /app/invoices/new, /app/invoices/templates, /app/invoices/templates/new, /app/clients, /app/receipts, /app/receipts/scan, /app/ai-invoice, /app/insight, /app/dashboard/insight, /app/workspaces, /app/profile, /app/settings/workspace, /app/settings/branding, /app/settings/theme, /app/settings/language, /app/settings/api, /auth/register, /auth/forgot
  test("SEC-08 the other screens of the app and the account pages", async ({ isolatedUser, guards }) => {
    const { page } = isolatedUser;
    for (const path of [
      ...["invoices", "invoices/new", "invoices/templates", "invoices/templates/new", "clients", "receipts", "receipts/scan"].map((name) => `/app/${name}`),
      ...["ai-invoice", "insight", "dashboard/insight", "workspaces", "profile"].map((name) => `/app/${name}`),
      ...["workspace", "branding", "theme", "language", "api"].map((name) => `/app/settings/${name}`),
      "/auth/register",
      "/auth/forgot",
    ]) {
      await page.goto(path, { waitUntil: "load" });
      await expect(page.locator("h1").first(), path).toBeVisible();
      await expectClean(guards);
    }
  });

  test(
    "SEC-08 /app/invoices/[id] with the Take payment button and snap.js",
    { annotation: covers("/app/invoices/[id]") },
    async ({ isolatedUser, guards }) => {
      const { page, factory } = isolatedUser;
      const invoice = await factory.createInvoice({ status: "SENT" });
      await page.goto(`/app/invoices/${invoice.id}`);
      await expect(invoiceHeading(page, invoice.number)).toBeVisible();
      await expect(page.getByRole("button", { name: "Take payment" })).toBeVisible();

      // snap.js was requested from the sandbox host (key prefix SB-Mid) and
      // executed under the page's CSP.
      await expect.poll(() => guards.snapRequests).toContain("https://app.sandbox.midtrans.com/snap/snap.js");
      await expect
        .poll(() => page.evaluate(() => typeof (window as unknown as { snap?: { pay?: unknown } }).snap?.pay))
        .toBe("function");
      await expectClean(guards);
    },
  );

  test("SEC-08 /devtools/perf and /devtools/ai-agents (platform admin)", { annotation: covers("/devtools/perf", "/devtools/ai-agents") }, async ({ persona, guards }) => {
    const { page } = await persona("platformAdmin");
    await page.goto("/devtools/perf", { waitUntil: "load" });
    await expect(page).toHaveURL((url) => url.pathname === "/devtools/perf");
    await expect(page.getByRole("heading", { name: "Performance observability" })).toBeVisible();
    await expectClean(guards);
    // The agent graph is drawn by a library with its own styles.
    await page.goto("/devtools/ai-agents", { waitUntil: "load" });
    await expect(page.locator("h1").first()).toBeVisible();
    await expectClean(guards);
  });
});

test(
  "SEC-13 every page load gets its own nonce, and injected markup cannot run code",
  { annotation: covers("/auth/login") },
  async ({ page, guards }) => {
    const nonceOf = async () => {
      const response = await page.goto("/auth/login");
      const scripts = (response!.headers()["content-security-policy"] ?? "").split("; ").find((part) => part.startsWith("script-src"))!;
      expect(scripts).not.toMatch(/unsafe-(inline|eval)/);
      return /'nonce-([^']+)'/.exec(scripts)![1];
    };
    expect(await nonceOf()).not.toBe(await nonceOf());

    // What an attacker can add through markup: an event handler, and a script in
    // a frame, which inherits the policy.
    await page.evaluate(() => {
      document.body.insertAdjacentHTML(
        "beforeend",
        '<img src="data:," onerror="window.injected = 1"><iframe srcdoc="<script>parent.injected = 2</scr' + 'ipt>"></iframe>',
      );
    });
    await expect.poll(() => guards.cspViolations.length).toBeGreaterThanOrEqual(2);
    expect(await page.evaluate(() => (window as unknown as { injected?: number }).injected)).toBeUndefined();

    // Answers that are not pages allow no scripts at all.
    const api = await page.request.get("/api/health");
    expect(api.headers()["content-security-policy"]).toContain("script-src 'none'");
    expect(api.headers()["strict-transport-security"]).toBe("max-age=63072000");
  },
);
