// INS-INT-*: revenue insight counts one workspace and one currency only.
// @covers: /api/insight/revenue (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/insight/revenue/route";
import { clearRateLimiters } from "@/lib/rate-limit";

import { createInvoice, createUser, createUserWithWorkspace, createWorkspace, DAY_MS, db, request, signInAs } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const insight = async (query = "") => {
  const response = await GET(request(`/api/insight/revenue${query}`));
  expect(response.status).toBe(200);
  return response.json();
};
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

beforeEach(() => clearRateLimiters());

describe("INS-INT-01 scope", () => {
  it("shows the active workspace, not everything the user ever created", async () => {
    const { user, organization } = await createUserWithWorkspace();
    const second = await createWorkspace(user);
    await createInvoice({ userId: user.id, organizationId: organization.id, total: 100_000, status: "PAID", client: "First" });
    await createInvoice({ userId: user.id, organizationId: second.id, total: 7_000, status: "PAID", client: "Second" });
    signInAs(user);

    // createWorkspace made the second workspace active.
    expect(sum((await insight()).revenue)).toBe(7_000);
    expect(sum((await insight(`?organizationId=${organization.id}`)).revenue)).toBe(100_000);
  });

  it("includes what colleagues invoiced, and refuses a workspace the user is not in", async () => {
    const { user, organization } = await createUserWithWorkspace();
    await createInvoice({ userId: user.id, organizationId: organization.id, total: 50_000, status: "PAID" });
    const colleague = await createUser();
    await db.membership.create({ data: { organizationId: organization.id, userId: colleague.id, role: "VIEWER" } });
    await db.user.update({ where: { id: colleague.id }, data: { activeOrganizationId: organization.id } });
    signInAs(colleague);
    expect(sum((await insight()).revenue)).toBe(50_000);

    const stranger = await createUserWithWorkspace();
    signInAs(stranger.user);
    expect(sum((await insight()).revenue)).toBe(0);
    expect((await GET(request(`/api/insight/revenue?organizationId=${organization.id}`))).status).toBe(403);
    signInAs(null);
    expect((await GET(request("/api/insight/revenue"))).status).toBe(401);
  });
});

describe("INS-INT-02 currencies and months", () => {
  it("reports one currency at a time, the most used one first", async () => {
    const { user, organization } = await createUserWithWorkspace();
    const base = { userId: user.id, organizationId: organization.id, status: "PAID" as const };
    await createInvoice({ ...base, currency: "USD", total: 1_050 });
    await createInvoice({ ...base, currency: "USD", total: 2_000 });
    await createInvoice({ ...base, currency: "IDR", total: 500_000 });
    signInAs(user);

    expect(await insight()).toMatchObject({ currency: "USD", currencies: ["USD", "IDR"], revenue: [0, 0, 0, 0, 0, 3_050], paid: [0, 0, 0, 0, 0, 2] });
    expect(await insight("?currency=idr")).toMatchObject({ currency: "IDR", revenue: [0, 0, 0, 0, 0, 500_000] });
    expect(await insight("?currency=EUR")).toMatchObject({ currency: "USD" });
  });

  it("groups by month and names the fastest payer and the overdue clients", async () => {
    const { user, organization } = await createUserWithWorkspace();
    const base = { userId: user.id, organizationId: organization.id };
    const now = new Date();
    const monthsAgo = (count: number, day: number) => new Date(now.getFullYear(), now.getMonth() - count, day, 12);
    const add = async (client: string, status: "PAID" | "OVERDUE", issuedAt: Date, paidAfterDays?: number) => {
      const invoice = await createInvoice({ ...base, client, status, total: 1_000_000 });
      const paidAt = paidAfterDays === undefined ? null : new Date(issuedAt.getTime() + paidAfterDays * DAY_MS);
      await db.invoice.update({ where: { id: invoice.id }, data: { issuedAt, paidAt } });
    };
    await add("PT Nusantara", "PAID", monthsAgo(5, 5), 2);
    await add("PT Samudra", "PAID", monthsAgo(4, 10), 10);
    await add("PT Garuda", "OVERDUE", monthsAgo(3, 1));
    await add("PT Nusantara", "PAID", monthsAgo(2, 5), 2);
    await add("PT Lama", "PAID", monthsAgo(9, 5), 1);
    signInAs(user);

    const body = await insight();
    expect(body.months).toEqual([5, 4, 3, 2, 1, 0].map((count) => monthsAgo(count, 1).toLocaleString("en-US", { month: "short" })));
    expect(body.revenue).toEqual([1_000_000, 1_000_000, 0, 1_000_000, 0, 0]);
    expect(body.paid).toEqual([1, 1, 0, 1, 0, 0]);
    expect(body.overdue).toEqual([0, 0, 1, 0, 0, 0]);
    expect(body.topClient).toEqual({ client: "PT Nusantara", averageDays: 2 });
    expect(body.overdueClients).toEqual(["PT Garuda"]);
  });
});
