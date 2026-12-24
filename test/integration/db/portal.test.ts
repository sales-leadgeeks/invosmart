// PORT-INT-*: the client portal's links, files and account statement.
// @covers: /api/clients/[id]/portal, /api/clients/[id]/statement, /api/share/clients/[id]/statement, /api/share/invoices/[id]/pdf, /api/share/invoices/[id]/receipts/[receiptId] (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST as resetPortal } from "@/app/api/clients/[id]/portal/route";
import { GET as ownStatement } from "@/app/api/clients/[id]/statement/route";
import { GET as sharedStatement } from "@/app/api/share/clients/[id]/statement/route";
import { GET as sharedPdf } from "@/app/api/share/invoices/[id]/pdf/route";
import { GET as sharedReceipt } from "@/app/api/share/invoices/[id]/receipts/[receiptId]/route";
import { openPortal, portalLink } from "@/lib/clients/portal";
import { loadStatement } from "@/lib/clients/statement";
import { balanceDue, refreshInvoiceBalance } from "@/lib/invoices/ledger";
import { createInvoiceShareToken } from "@/lib/invoice-delivery";
import { refreshInvoiceBalance } from "@/lib/invoices/ledger";
import { clearRateLimiters } from "@/lib/rate-limit";
import { createReceipt } from "@/lib/receipts/service";
import { createLinkToken } from "@/lib/signed-links";

import { createInvoice, createMember, createUserWithWorkspace, db, request, routeParams, signInAs, signOut } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const ZONE = "Asia/Jakarta";
const at = (date: string) => new Date(`${date}T10:00:00+07:00`);
const tokenOf = (url: string) => new URL(url).searchParams.get("token")!;
const statement = (id: string, token: string, query = "currency=IDR") =>
  sharedStatement(request(`/api/share/clients/${id}/statement?${query}&token=${encodeURIComponent(token)}`), routeParams({ id }));

const account = async () => {
  const context = await createUserWithWorkspace();
  const owner = { userId: context.user.id, organizationId: context.organization.id };
  const client = await db.client.create({ data: { name: "Acme", ...owner } });
  signInAs(context.user);
  return { ...context, client, owner, invoice: (data: object) => createInvoice({ ...owner, clientId: client.id, ...data }) };
};
const pay = async (invoiceId: string, amount: number, paidAt: Date, refundedAmount = 0) => {
  const payment = await db.payment.create({ data: { invoiceId, paidAmount: amount, refundedAmount, paidCurrency: "IDR", paidAt, method: "transfer" } });
  await db.$transaction((tx) => refreshInvoiceBalance(tx, invoiceId));
  return payment;
};

beforeEach(() => clearRateLimiters());

describe("PORT-INT-01 the link", () => {
  it("opens one client, until it expires or is replaced", async () => {
    const { client, owner } = await account();
    const other = await db.client.create({ data: { name: "Beta", ...owner } });
    const token = tokenOf(portalLink(client));
    expect((await openPortal(db, client.id, token))?.id).toBe(client.id);
    expect(await openPortal(db, other.id, token)).toBeNull();
    expect(await openPortal(db, client.id, createLinkToken({ kind: "quote", id: client.id }, 1))).toBeNull();
    expect(await openPortal(db, client.id, createLinkToken({ kind: "portal", id: client.id }, 1, new Date("2026-01-01")))).toBeNull();

    const response = await resetPortal(request(`/api/clients/${client.id}/portal`, { method: "POST" }), routeParams({ id: client.id }));
    expect(response.status).toBe(200);
    expect(await openPortal(db, client.id, token)).toBeNull();
    expect((await openPortal(db, client.id, tokenOf((await response.json()).data.url)))?.id).toBe(client.id);
  });

  it("can only be replaced by writers of the client's workspace", async () => {
    const { client, organization } = await account();
    const reset = async () => (await resetPortal(request(`/api/clients/${client.id}/portal`, { method: "POST" }), routeParams({ id: client.id }))).status;
    signInAs(await createMember(organization.id, "VIEWER"));
    expect(await reset()).toBe(403);
    signInAs((await createUserWithWorkspace()).user);
    expect(await reset()).toBe(404);
    signOut();
    expect(await reset()).toBe(401);
    expect((await db.client.findUniqueOrThrow({ where: { id: client.id } })).portalVersion).toBe(1);
  });
});

describe("PORT-INT-02 the statement", () => {
  it("runs a balance over invoices, credit notes and payments, and starts from what came before", async () => {
    const { client, owner, invoice, organization } = await account();
    const old = await invoice({ status: "SENT", total: 500_000, issuedAt: at("2026-01-10") });
    await pay(old.id, 200_000, at("2026-01-20"));
    const recent = await invoice({ status: "SENT", total: 1_000_000, issuedAt: at("2026-03-01") });
    await pay(recent.id, 400_000, at("2026-03-05"), 100_000);
    await db.creditNote.create({
      data: { invoiceId: recent.id, organizationId: organization.id, number: "CN-202603-001", amount: 50_000, tax: 0, taxes: [], currency: "IDR", reason: "Discount", issuedAt: at("2026-03-04"), createdById: owner.userId },
    });
    await pay(old.id, 300_000, at("2026-04-02"));
    // None of these belong in it.
    await invoice({ status: "DRAFT", total: 7, issuedAt: at("2026-03-02") });
    await invoice({ status: "VOID", total: 7, issuedAt: at("2026-03-02") });
    await invoice({ status: "SENT", total: 7, currency: "USD", issuedAt: at("2026-03-02") });
    await createInvoice({ ...owner, status: "SENT", total: 7, issuedAt: at("2026-03-02") });

    const result = await loadStatement(db, { organizationId: organization.id }, client.id, { currency: "IDR", from: "2026-03-01", to: "2026-03-31" }, ZONE);
    expect(result.opening).toBe(300_000);
    expect(result.entries.map(({ kind, amount, balance }) => [kind, amount, balance])).toEqual([
      ["invoice", 1_000_000, 1_300_000],
      ["creditNote", -50_000, 1_250_000],
      ["payment", -300_000, 950_000],
    ]);
    expect(result.closing).toBe(950_000);

    const year = await loadStatement(db, { organizationId: organization.id }, client.id, { currency: "IDR", from: "2026-01-01", to: "2026-12-31" }, ZONE);
    expect([year.opening, year.closing]).toEqual([0, 650_000]);
  });

  it("ends where the invoices do after a refund, with and without a credit note", async () => {
    const { client, owner, invoice, organization } = await account();
    const closing = async () => {
      const { closing: owed } = await loadStatement(db, { organizationId: organization.id }, client.id, { currency: "IDR", from: "2026-01-01", to: "2026-12-31" }, ZONE);
      const invoices = await db.invoice.findMany({ where: { clientId: client.id } });
      expect(owed).toBe(invoices.reduce((sum, row) => sum + balanceDue(row), 0));
      return owed;
    };
    const refresh = (id: string) => db.$transaction((tx) => refreshInvoiceBalance(tx, id));
    const goodwill = await invoice({ status: "SENT", total: 30_000, issuedAt: at("2026-03-01") });
    await pay(goodwill.id, 30_000, at("2026-03-02"), 5_000);
    await refresh(goodwill.id);
    expect(await closing()).toBe(0);

    const corrected = await invoice({ status: "SENT", total: 30_000, issuedAt: at("2026-03-01") });
    await pay(corrected.id, 30_000, at("2026-03-02"), 5_000);
    await db.creditNote.create({
      data: { invoiceId: corrected.id, organizationId: organization.id, number: "CN-202603-002", amount: 5_000, tax: 0, taxes: [], currency: "IDR", reason: "Discount", issuedAt: at("2026-03-04"), createdById: owner.userId },
    });
    await refresh(corrected.id);
    expect(await closing()).toBe(0);

    const returned = await invoice({ status: "SENT", total: 30_000, issuedAt: at("2026-03-01") });
    await pay(returned.id, 30_000, at("2026-03-02"), 30_000);
    await refresh(returned.id);
    expect(await closing()).toBe(30_000);
  });

  it("is a PDF for the link and for members, and 404 for everyone else", async () => {
    const { client, invoice } = await account();
    await invoice({ status: "SENT", total: 500_000 });
    const token = tokenOf(portalLink(client));
    const own = () => ownStatement(request(`/api/clients/${client.id}/statement?currency=IDR`), routeParams({ id: client.id }));
    expect((await own()).headers.get("content-type")).toBe("application/pdf");
    signInAs((await createUserWithWorkspace()).user);
    expect((await own()).status).toBe(404);

    signOut();
    expect((await own()).status).toBe(401);
    const file = await statement(client.id, token);
    expect(file.status).toBe(200);
    expect(Buffer.from(await file.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
    expect((await statement(client.id, `${token}x`)).status).toBe(404);
    expect((await statement(client.id, token, "currency=IDR&from=2026-03-01&to=2026-02-01")).status).toBe(400);
    expect((await statement(client.id, token, "currency=IDR&from=yesterday")).status).toBe(400);
  });
});

describe("PORT-INT-03 files behind an invoice link", () => {
  it("serves the invoice and its own receipts, and no other invoice's", async () => {
    const { invoice } = await account();
    const [first, second] = [await invoice({ status: "SENT", total: 500_000 }), await invoice({ status: "SENT", total: 500_000 })];
    const { receipt } = await createReceipt(db, { paymentId: (await pay(first.id, 500_000, new Date())).id, positionPreset: "bottom_right" });
    signOut();
    const token = (id: string) => encodeURIComponent(createInvoiceShareToken(id));
    const file = (id: string, of = id) => sharedPdf(request(`/api/share/invoices/${id}/pdf?token=${token(of)}`), routeParams({ id }));
    const receiptFile = (id: string) =>
      sharedReceipt(request(`/api/share/invoices/${id}/receipts/${receipt.id}?token=${token(id)}`), routeParams({ id, receiptId: receipt.id }));

    expect((await file(first.id)).status).toBe(200);
    expect((await file(first.id, second.id)).status).toBe(404);
    expect((await receiptFile(first.id)).headers.get("content-type")).toBe("application/pdf");
    expect((await receiptFile(second.id)).status).toBe(404);
  });
});
