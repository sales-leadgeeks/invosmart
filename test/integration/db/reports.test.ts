// REP-INT-*: the numbers of every report against rows whose totals are worked out by hand.
// @covers: /api/reports/[report]/export, /api/ai/invoice-insight (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST as askInsight } from "@/app/api/ai/invoice-insight/route";
import { GET as exportReport } from "@/app/api/reports/[report]/export/route";
import { toInstant } from "@/lib/dates";
import { calculateInvoice, type TaxRef } from "@/lib/invoices/calculate";
import { createCreditNote, recordPayment, voidInvoice } from "@/lib/invoices/ledger";
import { clearRateLimiters } from "@/lib/rate-limit";
import { agingReport } from "@/lib/reports/aging";
import { cashFlowReport } from "@/lib/reports/cash-flow";
import { profitReport } from "@/lib/reports/profit";
import { revenueReport } from "@/lib/reports/revenue";
import { taxReport } from "@/lib/reports/tax";

import { readXlsx } from "../../helpers/xlsx";
import { createUser, createUserWithWorkspace, db, forceStubStatus, request, resetStub, routeParams, signInAs, stubRequests, uid } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const ZONE = "Asia/Jakarta";
const PPN: TaxRef = { name: "PPN", rateBps: 1_100 };
const YEAR = { from: "2026-01-01", to: "2026-12-31" };

const workspace = async (timeZone = ZONE) => {
  const { user, organization } = await createUserWithWorkspace();
  await db.organization.update({ where: { id: organization.id }, data: { timeZone } });
  const actor = { organizationId: organization.id, userId: user.id, source: "app" };
  const at = (date: string, hour = 12) => toInstant(date, timeZone, { hour, minute: 0, second: 0 });
  type Options = { client?: string; clientId?: string; price?: number; taxes?: TaxRef[]; currency?: string; issued?: string; due?: string | null; status?: "DRAFT" | "SENT" };
  const invoice = async ({ client = "Acme", clientId, price = 100_000, taxes = [], currency = "IDR", issued = "2026-01-10", due = null, status = "SENT" }: Options = {}) => {
    const items = [{ name: "Work", qty: 1, price }];
    const { subtotal, tax, total, taxes: lines } = calculateInvoice({ items, taxes });
    return db.invoice.create({
      data: { number: `REP-${uid()}`, client, clientId, items, subtotal, tax, total, taxes: lines, currency, status, issuedAt: at(issued), dueAt: due ? at(due, 23) : null, userId: user.id, organizationId: organization.id },
    });
  };
  const pay = (invoiceId: string, amount: number, date: string) => recordPayment(db, actor, invoiceId, { amount, paidAt: at(date), method: "cash" }, at(date, 13));
  const credit = (invoiceId: string, amount: number, date: string) => createCreditNote(db, actor, invoiceId, { amount, reason: "Returned" }, at(date));
  const category = async (key: string) =>
    (await db.expenseCategory.findFirst({ where: { organizationId: organization.id, key } })) ?? db.expenseCategory.create({ data: { organizationId: organization.id, key } });
  const spend = async (key: string, amount: number, date: string, extra: { tax?: number; currency?: string } = {}) =>
    db.expense.create({ data: { organizationId: organization.id, categoryId: (await category(key)).id, vendor: "Shop", amount, spentOn: new Date(`${date}T00:00:00Z`), ...extra } });
  const scope = (currency = "IDR") => ({ organizationId: organization.id, currency, timeZone });
  return { user, organization, actor, invoice, pay, credit, spend, scope, at };
};

const download = (report: string, query = "", headers: Record<string, string> = {}) =>
  exportReport(request(`/api/reports/${report}/export?${query}`, { headers }), routeParams({ report }));
const sheetsOf = async (response: Response) => readXlsx(new Uint8Array(await response.arrayBuffer()));

beforeEach(() => clearRateLimiters());

describe("REP-INT-01 receivables by age", () => {
  it("puts each balance in its age, by calendar day, and leaves out what is not owed", async () => {
    const w = await workspace();
    const acme = await db.client.create({ data: { name: "Acme Baru", userId: w.user.id, organizationId: w.organization.id } });
    // On 1 April: due today, 1, 30, 31, 60, 61, 90 and 91 days ago.
    const due = ["2026-04-01", "2026-03-31", "2026-03-02", "2026-03-01", "2026-01-31", "2026-01-30", "2026-01-01", "2025-12-31"];
    for (const [index, date] of due.entries()) await w.invoice({ client: "Acme", clientId: acme.id, price: 10 ** index, due: date });
    await w.invoice({ client: "Umum", price: 7_000, due: null });

    const partly = await w.invoice({ client: "Umum", price: 50_000, due: "2026-03-31" });
    await w.pay(partly.id, 20_000, "2026-03-20");
    await w.credit(partly.id, 5_000, "2026-03-21");
    const paid = await w.invoice({ price: 99, due: "2026-03-01" });
    await w.pay(paid.id, 99, "2026-03-05");
    await voidInvoice(db, w.actor, (await w.invoice({ price: 77, due: "2026-03-01" })).id, "Wrong");
    await w.invoice({ price: 55, due: "2026-03-01", status: "DRAFT" });
    await w.invoice({ price: 1_050, currency: "USD", due: "2026-03-01" });

    const report = await agingReport(db, w.scope(), "2026-04-01");
    expect(report.clients).toEqual([
      // The saved client goes by its current name.
      { clientId: acme.id, client: "Acme Baru", invoices: 8, current: 1, days1to30: 10 + 100, days31to60: 1_000 + 10_000, days61to90: 100_000 + 1_000_000, over90: 10_000_000, total: 11_111_111 },
      { clientId: null, client: "Umum", invoices: 2, current: 7_000, days1to30: 25_000, days31to60: 0, days61to90: 0, over90: 0, total: 32_000 },
    ]);
    expect(report.totals).toMatchObject({ current: 7_001, total: 11_143_111 });
    expect((await agingReport(db, w.scope("USD"), "2026-04-01")).totals).toMatchObject({ days31to60: 1_050, total: 1_050 });
  });

  it("changes day at midnight in the workspace's time zone", async () => {
    const w = await workspace("America/New_York");
    // 03:59 UTC on 2 April is 23:59 on 1 April in New York.
    const { id } = await w.invoice({ due: "2026-04-01" });
    await db.invoice.update({ where: { id }, data: { dueAt: new Date("2026-04-02T03:59:59Z") } });
    expect((await agingReport(db, w.scope(), "2026-04-01")).totals.current).toBe(100_000);
    expect((await agingReport(db, w.scope(), "2026-04-02")).totals.days1to30).toBe(100_000);
  });
});

describe("REP-INT-02 revenue by client", () => {
  it("counts invoices, credit notes and payments on their own dates", async () => {
    const w = await workspace();
    const january = await w.invoice({ client: "Acme", price: 100_000, issued: "2026-01-31" });
    await w.pay(january.id, 40_000, "2026-02-10");
    await w.credit(january.id, 10_000, "2026-02-15");
    await w.pay(january.id, 50_000, "2026-03-02");
    const other = await w.invoice({ client: "Beta", price: 30_000, issued: "2026-02-01" });
    await w.pay(other.id, 30_000, "2026-02-03");
    await w.invoice({ client: "Beta", price: 999, issued: "2026-02-05", status: "DRAFT" });

    expect(await revenueReport(db, w.scope(), { from: "2026-02-01", to: "2026-02-28" })).toEqual({
      clients: [
        { clientId: null, client: "Acme", invoices: 0, invoiced: -10_000, received: 40_000, averageDaysToPay: null },
        { clientId: null, client: "Beta", invoices: 1, invoiced: 30_000, received: 30_000, averageDaysToPay: 2 },
      ],
      totals: { invoices: 1, invoiced: 20_000, received: 70_000 },
    });
    expect((await revenueReport(db, w.scope(), YEAR)).clients[0]).toMatchObject({ client: "Acme", invoiced: 90_000, received: 90_000, averageDaysToPay: 30 });
  });

  it("subtracts a refund from the payment it belongs to and ignores money on a void invoice", async () => {
    const w = await workspace();
    const invoice = await w.invoice({ price: 100_000 });
    const { payment } = await w.pay(invoice.id, 100_000, "2026-01-20");
    await db.payment.update({ where: { id: payment.id }, data: { refundedAmount: 25_000 } });
    const voided = await w.invoice({ price: 60_000 });
    await voidInvoice(db, w.actor, voided.id, "Wrong");
    await db.payment.create({ data: { invoiceId: voided.id, paidAmount: 60_000, paidCurrency: "IDR", paidAt: w.at("2026-01-21") } });
    expect((await revenueReport(db, w.scope(), YEAR)).totals).toEqual({ invoices: 1, invoiced: 100_000, received: 75_000 });
  });
});

describe("REP-INT-03 tax", () => {
  it("adds up tax by name and rate on the invoice date, takes back credit notes, and lists input tax apart", async () => {
    const w = await workspace();
    const half: TaxRef = { name: "PPnBM", rateBps: 250 };
    const first = await w.invoice({ price: 100_000, taxes: [PPN], issued: "2026-01-31" });
    await w.invoice({ price: 200_005, taxes: [PPN, half], issued: "2026-01-01" });
    await w.invoice({ price: 400_000, taxes: [PPN], issued: "2026-02-01" });
    await w.invoice({ price: 1_000_000, taxes: [PPN], issued: "2026-01-15", status: "DRAFT" });
    await w.invoice({ price: 1_000, taxes: [PPN], currency: "USD", issued: "2026-01-15" });
    // Written by the previous release: an amount without tax lines.
    const legacy = await w.invoice({ price: 50_000, issued: "2026-01-20" });
    await db.invoice.update({ where: { id: legacy.id }, data: { tax: 5_000, total: 55_000 } });
    // A credit in January for an invoice of January, and one in February.
    await w.credit(first.id, 55_500, "2026-01-31");
    await w.credit(first.id, 11_100, "2026-02-02");
    await w.spend("supplies", 111_000, "2026-01-31", { tax: 11_000 });
    await w.spend("meals", 50_000, "2026-01-31");
    await w.spend("supplies", 222_000, "2026-02-01", { tax: 22_000 });

    const report = await taxReport(db, w.scope(), { from: "2026-01-01", to: "2026-01-31" });
    expect(report.output).toEqual([
      { name: "PPN", rateBps: 1_100, base: 300_005, tax: 11_000 + 22_001, creditedBase: 50_000, creditedTax: 5_500 },
      { name: "PPnBM", rateBps: 250, base: 200_005, tax: 5_000, creditedBase: 0, creditedTax: 0 },
      { name: "Tax", rateBps: 1_000, base: 50_000, tax: 5_000, creditedBase: 0, creditedTax: 0 },
    ]);
    expect(report.input).toEqual([{ category: { id: expect.any(String), key: "supplies", name: null }, expenses: 1, amount: 111_000, tax: 11_000 }]);
    expect(report.totals).toEqual({ output: 37_501, input: 11_000, difference: 26_501 });
    // Every invoice that counts, minus its credits, must reconcile with the invoice rows.
    const { _sum } = await db.invoice.aggregate({ where: { organizationId: w.organization.id, currency: "IDR", status: "SENT", issuedAt: { lt: w.at("2026-02-01", 0) } }, _sum: { tax: true } });
    expect(Number(_sum.tax)).toBe(report.totals.output + 5_500);
  });
});

describe("REP-INT-04 cash flow", () => {
  it("groups what is owed by week from Monday, with overdue, later and undated apart", async () => {
    const w = await workspace();
    // Thursday 24 December 2026.
    await w.invoice({ price: 1, due: "2026-12-23" });
    await w.invoice({ price: 10, due: "2026-12-24" });
    await w.invoice({ price: 100, due: "2026-12-27" });
    await w.invoice({ price: 1_000, due: "2026-12-28" });
    const partly = await w.invoice({ price: 30_000, due: "2027-01-03" });
    await w.pay(partly.id, 20_000, "2026-12-01");
    await w.invoice({ price: 100_000, due: "2027-03-14" });
    await w.invoice({ price: 1_000_000, due: "2027-03-15" });
    await w.invoice({ price: 10_000_000, due: null });
    const report = await cashFlowReport(db, w.scope(), "2026-12-24");
    expect(report.overdue).toEqual({ amount: 1, count: 1 });
    expect(report.weeks).toHaveLength(12);
    expect(report.weeks.slice(0, 2)).toEqual([
      { from: "2026-12-24", to: "2026-12-27", amount: 110, count: 2 },
      { from: "2026-12-28", to: "2027-01-03", amount: 11_000, count: 2 },
    ]);
    expect(report.weeks[11]).toEqual({ from: "2027-03-08", to: "2027-03-14", amount: 100_000, count: 1 });
    expect(report.later).toEqual({ amount: 1_000_000, count: 1 });
    expect(report.withoutDueDate).toEqual({ amount: 10_000_000, count: 1 });
    // On a Monday the first week is a full one.
    expect((await cashFlowReport(db, w.scope(), "2026-12-28")).weeks[0]).toMatchObject({ from: "2026-12-28", to: "2027-01-03" });
  });

  it("counts what active schedules will invoice, on the day each invoice will be due", async () => {
    const w = await workspace();
    const schedule = (data: object) =>
      db.recurringInvoice.create({
        data: {
          organizationId: w.actor.organizationId, userId: w.actor.userId, client: "Acme", currency: "IDR", items: [], subtotal: 500, tax: 0, total: 500,
          unit: "MONTH", interval: 1, startOn: "2026-12-26", nextOn: "2026-12-26", dueInDays: 7, ...data,
        },
      });
    await schedule({});
    await schedule({ status: "PAUSED" });
    await schedule({ currency: "USD" });
    await schedule({ endOn: "2026-12-26", total: 70 });
    const { weeks, later } = await cashFlowReport(db, w.scope(), "2026-12-24");
    // Due 2 January, 2 February and 5 March; the next would be beyond the 12 weeks.
    expect(weeks.filter(({ count }) => count > 0)).toEqual([
      { from: "2026-12-28", to: "2027-01-03", amount: 570, count: 2 },
      { from: "2027-02-01", to: "2027-02-07", amount: 500, count: 1 },
      { from: "2027-03-01", to: "2027-03-07", amount: 500, count: 1 },
    ]);
    expect(later).toEqual({ amount: 0, count: 0 });
  });
});

describe("REP-INT-05 profit", () => {
  const setup = async () => {
    const w = await workspace();
    const invoice = await w.invoice({ price: 100_000, taxes: [PPN], issued: "2026-01-15" });
    await w.pay(invoice.id, 55_500, "2026-01-31");
    await w.credit(invoice.id, 11_100, "2026-02-10");
    await w.pay(invoice.id, 44_400, "2026-02-28");
    await w.spend("supplies", 22_200, "2026-01-31", { tax: 2_200 });
    await w.spend("meals", 80_000, "2026-02-01");
    await w.spend("supplies", 999, "2025-12-31");
    await w.spend("supplies", 500, "2026-01-05", { currency: "USD" });
    return w;
  };
  const by = ({ months }: Awaited<ReturnType<typeof profitReport>>) => months.map(({ month, income, expenses, profit }) => [month.slice(0, 7), income, expenses, profit]);
  const range = { from: "2026-01-01", to: "2026-02-28" };

  it("follows the money or the invoices, with or without tax", async () => {
    const w = await setup();
    const received = { basis: "received", includeTax: false } as const;
    const net = await profitReport(db, w.scope(), range, received);
    expect(by(net)).toEqual([
      ["2026-01", 50_000, 20_000, 30_000],
      ["2026-02", 40_000, 80_000, -40_000],
    ]);
    expect(net.totals).toEqual({ income: 90_000, expenses: 100_000, profit: -10_000 });
    expect(net.categories.map(({ category, amount }) => [category.key, amount])).toEqual([["meals", 80_000], ["supplies", 20_000]]);
    expect(by(await profitReport(db, w.scope(), range, { ...received, includeTax: true }))).toEqual([
      ["2026-01", 55_500, 22_200, 33_300],
      ["2026-02", 44_400, 80_000, -35_600],
    ]);
    expect(by(await profitReport(db, w.scope(), range, { basis: "invoiced", includeTax: false }))).toEqual([
      ["2026-01", 100_000, 20_000, 80_000],
      ["2026-02", -10_000, 80_000, -90_000],
    ]);
  });

  it("shows a running year up to this month, and a custom period inside a month", async () => {
    const w = await setup();
    const now = new Date("2026-03-10T00:00:00Z");
    expect((await profitReport(db, w.scope(), YEAR, { basis: "received", includeTax: true }, now)).months.map(({ month }) => month)).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
    const part = await profitReport(db, w.scope(), { from: "2026-01-31", to: "2026-02-01" }, { basis: "received", includeTax: true });
    expect(by(part)).toEqual([["2026-01", 55_500, 22_200, 33_300], ["2026-02", 0, 80_000, -80_000]]);
  });
});

describe("REP-INT-06 export and access", () => {
  it("exports the numbers on screen for every report, in both formats and languages", async () => {
    const w = await workspace();
    signInAs(w.user);
    const invoice = await w.invoice({ client: "=Acme", price: 1_000, currency: "USD", taxes: [PPN], issued: "2026-01-15", due: "2026-02-01" });
    await w.pay(invoice.id, 110, "2026-01-20");
    await w.spend("supplies", 1_110, "2026-01-31", { tax: 110, currency: "USD" });
    const query = "currency=USD&period=custom&from=2026-01-01&to=2026-01-31";

    const revenue = await download("revenue", query);
    expect(revenue.headers.get("content-disposition")).toBe('attachment; filename="revenue-USD-2026-01-01-2026-01-31.xlsx"');
    const [{ rows }] = await sheetsOf(revenue);
    expect(rows[1].slice(0, 4)).toEqual([
      { type: "text", value: "=Acme", format: "@" },
      { type: "number", value: 1, format: "General" },
      { type: "number", value: 11.1, format: "#,##0.00" },
      { type: "number", value: 1.1, format: "#,##0.00" },
    ]);

    const tax = await sheetsOf(await download("tax", query, { "accept-language": "id" }));
    expect(tax.map(({ name }) => name)).toEqual(["Pajak keluaran", "Pajak masukan"]);
    expect(tax[0].rows[1].slice(0, 4).map(({ value }) => value)).toEqual(["PPN", 0.11, 10, 1.1]);
    expect(tax[1].rows[1].slice(0, 4).map(({ value }) => value)).toEqual(["Perlengkapan kantor", 1, 11.1, 1.1]);

    const aging = (await (await download("aging", "currency=USD&format=csv")).text()).split("\r\n");
    expect(aging[1]).toMatch(/^'=Acme,.*10\.00,USD$/);
    const profit = await sheetsOf(await download("profit", `${query}&basis=invoiced&tax=included`));
    expect(profit[0].rows[1].map(({ value }) => value)).toEqual(["2026-01", 11.1, 11.1, 0, "USD"]);
    const cash = await sheetsOf(await download("cash-flow", "currency=USD"));
    expect(cash[0].rows).toHaveLength(1 + 1 + 12 + 2);
  });

  it("is open to viewers and closed to other workspaces and visitors", async () => {
    const owner = await workspace();
    await owner.invoice({ client: "Secret client", due: "2026-02-01" });
    const viewer = await createUser();
    await db.membership.create({ data: { organizationId: owner.organization.id, userId: viewer.id, role: "VIEWER" } });
    await db.user.update({ where: { id: viewer.id }, data: { activeOrganizationId: owner.organization.id } });
    signInAs(viewer);
    expect((await sheetsOf(await download("aging")))[0].rows[1][0].value).toBe("Secret client");

    const stranger = await workspace();
    signInAs(stranger.user);
    expect((await sheetsOf(await download("aging")))[0].rows).toHaveLength(2);
    expect((await download("aging", `organizationId=${owner.organization.id}`)).status).toBe(403);
    expect((await download("everything")).status).toBe(404);
    expect((await download("aging", "format=pdf")).status).toBe(400);
    signInAs(null);
    expect((await download("aging")).status).toBe(401);
  });
});

describe("REP-INT-07 AI insight", () => {
  const ask = (body?: unknown, headers: Record<string, string> = {}) => askInsight(request("/api/ai/invoice-insight", { method: "POST", body, headers }), routeParams({}));

  it("sends the workspace's own numbers, as money received, and returns only the text", async () => {
    await resetStub();
    const w = await workspace();
    signInAs(w.user);
    const invoice = await w.invoice({ client: "PT Nusantara", price: 1_000_000 });
    await recordPayment(db, w.actor, invoice.id, { amount: 400_000, paidAt: new Date(), method: "cash" });
    const response = await ask({ currency: "IDR" }, { "accept-language": "id" });
    expect(response.status).toBe(200);
    expect(Object.keys((await response.json()).data).sort()).toEqual(["insight", "recommendation"]);
    const [call] = await stubRequests();
    const { messages } = call.json as { messages: Array<{ content: string }> };
    expect(messages[0].content).toContain("plain Indonesian");
    const summary = JSON.parse(messages[1].content.replace("Financial summary:\n", ""));
    expect(summary).toMatchObject({ received: "Rp\u00a0400.000", outstanding: "Rp\u00a0600.000", clients: [{ client: "PT Nusantara", received: "Rp\u00a0400.000" }] });
    // Numbers in the request are not accepted: the server reads its own.
    expect((await ask({ summary: { received: 1 } })).status).toBe(400);
  });

  it("says so when the provider fails instead of making something up", async () => {
    await resetStub();
    const w = await workspace();
    signInAs(w.user);
    await forceStubStatus("/openai/v1/chat/completions", 503, 3);
    const failed = await ask();
    expect([failed.status, (await failed.json()).code]).toEqual([502, "AI_UNAVAILABLE"]);
    const keys = { openai: process.env.OPENAI_API_KEY, gemini: process.env.GEMINI_API_KEY };
    process.env.OPENAI_API_KEY = "";
    process.env.GEMINI_API_KEY = "";
    try {
      const missing = await ask();
      expect([missing.status, (await missing.json()).code]).toEqual([503, "AI_NOT_CONFIGURED"]);
    } finally {
      process.env.OPENAI_API_KEY = keys.openai;
      process.env.GEMINI_API_KEY = keys.gemini;
    }
    signInAs(null);
    expect((await ask()).status).toBe(401);
  });
});
