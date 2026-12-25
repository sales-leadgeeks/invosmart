// F11 Dashboard and insight: DSH-01..05 (plan .plans/e2e-scenarios.md, "F11 Dashboard and insight").
//
// Verified against the code:
// - /app/dashboard (server page): h1 "Who owes you", "Outstanding" (balance of
//   open invoices) split into "Overdue" and "Not due yet", "Received this month"
//   (payments), "Drafts", the overdue invoices to follow up and the 8 newest.
// - Auto-OVERDUE: GET /api/invoices/<id> turns a SENT/UNPAID invoice with a
//   past dueAt into OVERDUE (isInvoiceOverdue); GET /api/invoices also runs
//   markOverdueInvoices for the workspace.
// - GET /api/insight/revenue (lib/reports/insight.ts): six months of money
//   received by payment month, paid and overdue counts, topClient (fastest to
//   pay) and overdueClients. The page for it is /app/reports (reports.spec.ts).
// - Paid invoices come from factory.payInvoiceViaMidtrans (real attempt +
//   signed settlement), which records exactly one Payment per invoice.
import { expect, test, type Api, type IsolatedUser } from "../../fixtures";
import { dashboardHeading, fact, formatMoney, statusTab, tableRow } from "../../support/ui";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

const tag = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const idr = (amount: number) => formatMoney(amount, "IDR");

type RevenueInsight = {
  months: string[];
  revenue: number[];
  paid: number[];
  overdue: number[];
  topClient: { client: string; averageDays: number } | null;
  overdueClients: string[];
};

const sum = (values: number[]) => values.reduce((acc, value) => acc + value, 0);

/** Two invoices paid via Midtrans plus one SENT invoice that is 3 days past due, turned OVERDUE. */
async function seedPaidAndOverdue(factory: IsolatedUser["factory"], api: Api) {
  const id = tag();
  const paidA = await factory.createInvoice({ client: `DSH paid A ${id}`, status: "SENT", items: [{ name: "Konsultasi", qty: 2, price: 300_000 }] });
  const paidB = await factory.createInvoice({ client: `DSH paid B ${id}`, status: "SENT", items: [{ name: "Desain", qty: 1, price: 450_000 }] });
  await factory.payInvoiceViaMidtrans(paidA);
  await factory.payInvoiceViaMidtrans(paidB);
  const late = await factory.createInvoice({
    client: `DSH overdue ${id}`,
    status: "SENT",
    dueAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
    items: [{ name: "Retainer", qty: 1, price: 200_000 }],
  });
  expect(late.status).toBe("SENT");
  const reread = await api.get(`/api/invoices/${late.id}`);
  expect(reread.status()).toBe(200);
  expect((await reread.json()).data.status).toBe("OVERDUE");
  return { paidA, paidB, late, revenue: paidA.total + paidB.total };
}

test.describe("dashboard", () => {
  test(
    "DSH-01 the dashboard sums what was received, is outstanding and is overdue, and lists what needs attention",
    { tag: "@smoke", annotation: covers("/app/dashboard", "/api/invoices", "/api/invoices/[id]") },
    async ({ isolatedUser }) => {
      const { page, api, factory } = isolatedUser;
      const { paidA, paidB, late, revenue } = await seedPaidAndOverdue(factory, api);
      const open = await factory.createInvoice({ status: "SENT", items: [{ name: "Open work", qty: 1, price: 100_000 }] });
      await factory.createInvoice({ currency: "USD", status: "SENT", taxRate: 0, items: [{ name: "Abroad", qty: 1, price: 1_050 }] });
      await factory.createInvoice();

      await page.goto("/app/dashboard");
      await expect(dashboardHeading(page)).toBeVisible();
      await expect(fact(page, "Received this month")).toHaveText(idr(revenue));
      // Currencies are listed next to each other, never added up.
      await expect(fact(page, "Outstanding")).toContainText(idr(open.total + late.total));
      await expect(fact(page, "Outstanding")).toContainText("$10.50");
      await expect(fact(page, "Overdue")).toHaveText(idr(late.total));
      await expect(fact(page, "Drafts")).toHaveText("1");
      for (const invoice of [paidA, paidB, late, open]) await expect(tableRow(page, invoice.number)).toBeVisible();
      await expect(page.getByRole("listitem").filter({ hasText: late.client })).toContainText(idr(late.total));

      await page.getByRole("link", { name: "Overdue", exact: true }).click();
      await expect(statusTab(page, "Overdue")).toHaveAttribute("aria-current", "page");
      await expect(tableRow(page, late.number)).toBeVisible();
      await expect(tableRow(page, paidA.number)).toHaveCount(0);

      const body = (await (await api.get("/api/invoices")).json()) as { stats: Record<string, unknown>; filterCounts: Record<string, number> };
      expect(body.stats).toEqual({ revenue: [{ currency: "IDR", amount: revenue }], unpaid: 0, overdue: 1 });
      expect(body.filterCounts).toMatchObject({ ALL: 6, PAID: 2, OVERDUE: 1, SENT: 2, DRAFT: 1, UNPAID: 0, VOID: 0 });
    },
  );

  test(
    "DSH-02 GET /api/insight/revenue counts the money received and names the overdue client",
    { annotation: covers("/api/insight/revenue") },
    async ({ isolatedUser }) => {
      const { api, factory } = isolatedUser;
      const { paidA, paidB, late, revenue } = await seedPaidAndOverdue(factory, api);

      const response = await api.get("/api/insight/revenue");
      expect(response.status()).toBe(200);
      const insight = (await response.json()) as RevenueInsight;
      expect(insight.months).toHaveLength(6);
      expect(sum(insight.revenue)).toBe(revenue);
      expect(sum(insight.paid)).toBe(2);
      expect(sum(insight.overdue)).toBe(1);
      // All three were issued now, so they land in the current (last) month.
      expect(insight.revenue.at(-1)).toBe(revenue);
      expect(insight.overdueClients).toEqual([late.client]);
      expect([paidA.client, paidB.client]).toContain(insight.topClient?.client);
    },
  );

  test(
    "DSH-03 an empty workspace renders the dashboard empty state and has no revenue, without page errors",
    { annotation: covers("/app/dashboard", "/api/invoices", "/api/insight/revenue") },
    async ({ isolatedUser, guards }) => {
      const { page, api } = isolatedUser;

      await page.goto("/app/dashboard");
      await expect(dashboardHeading(page)).toBeVisible();
      await expect(page.getByText("No invoices yet")).toBeVisible();
      await expect(page.getByText("Nothing is overdue.")).toBeVisible();
      await expect(fact(page, "Received this month")).toHaveText(idr(0));
      await expect(fact(page, "Outstanding")).toHaveText(idr(0));

      const insight = (await (await api.get("/api/insight/revenue")).json()) as RevenueInsight;
      expect(sum(insight.revenue) + sum(insight.paid) + sum(insight.overdue)).toBe(0);
      expect(insight.topClient).toBeNull();
      expect(insight.overdueClients).toEqual([]);

      expect(guards.pageErrors.map((error) => error.message)).toEqual([]);
    },
  );

  test(
    "DSH-04 the setup checklist follows what is in the workspace and can be hidden for good",
    { annotation: covers("/app/dashboard", "/api/workspaces/[id]") },
    async ({ isolatedUser }) => {
      const { page, factory } = isolatedUser;
      const progress = (count: number) => page.getByText(`Done: ${count} of 5`);

      await page.goto("/app/dashboard");
      await expect(page.getByRole("heading", { name: "Set up your workspace" })).toBeVisible();
      // Online payment is set up in this environment, so clients can already pay.
      await expect(progress(1)).toBeVisible();

      await page.getByRole("link", { name: "Add your business details" }).click();
      await page.getByLabel("Address").fill("Jl. Merdeka 1, Bandung");
      await page.getByLabel("How clients can pay").fill("BCA 1234567890 a.n. Studio Rani");
      await page.getByRole("button", { name: "Save business details" }).click();
      await expect(page.getByText("Workspace settings saved")).toBeVisible();

      await factory.createClient();
      await factory.createInvoice();
      await page.goto("/app/dashboard");
      await expect(progress(4)).toBeVisible();
      await expect(page.getByRole("link", { name: "Issue it and send it" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Create your first invoice" })).toHaveCount(0);

      await page.getByRole("button", { name: "Hide this list" }).click();
      await expect(page.getByRole("heading", { name: "Set up your workspace" })).toHaveCount(0);
      await page.reload();
      await expect(dashboardHeading(page)).toBeVisible();
      await expect(page.getByRole("heading", { name: "Set up your workspace" })).toHaveCount(0);
    },
  );

  test(
    "DSH-05 the page has one thing to do next, the oldest overdue invoice: its tile is lit and the main button opens it",
    { annotation: covers("/app/dashboard", "/app/invoices/[id]") },
    async ({ isolatedUser }) => {
      const { page, factory } = isolatedUser;
      const day = 24 * 60 * 60 * 1000;
      const late = (days: number) => factory.createInvoice({ status: "SENT", dueAt: new Date(Date.now() - days * day), items: [{ name: "Retainer", qty: 1, price: 200_000 }] });
      const [newer, older] = [await late(3), await late(12)];
      const tile = (number: string) => page.locator("[data-tile]").filter({ hasText: number });
      /** The light lies exactly under the tile. */
      const isLit = async (number: string) => {
        const [light, under] = [(await page.locator("[data-lit]").boundingBox())!, (await tile(number).boundingBox())!];
        return Math.abs(light.y - under.y) < 1 && Math.abs(light.height - under.height) < 1;
      };
      const played = async () => (await page.context().cookies()).some(({ name }) => name === "invosmart.dashboard");

      for (const reducedMotion of ["reduce", "no-preference"] as const) {
        await page.emulateMedia({ reducedMotion });
        await page.context().clearCookies({ name: "invosmart.dashboard" });
        await page.goto("/app/dashboard");
        // It is remembered when the scene is over.
        await expect.poll(played).toBe(true);
        await expect(fact(page, "Outstanding")).toHaveText(idr(newer.total + older.total));
        await expect(fact(page, "Overdue")).toHaveText(idr(newer.total + older.total));
        expect(await isLit(older.number)).toBe(true);
      }

      // The light goes to the invoice somebody means, and back.
      await tile(newer.number).hover();
      await expect.poll(() => isLit(newer.number)).toBe(true);
      await page.getByRole("heading", { level: 1 }).hover();
      await expect.poll(() => isLit(older.number)).toBe(true);

      await page.getByRole("link", { name: `Open invoice ${older.number}` }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/app/invoices/${older.id}$`));
    },
  );
});
