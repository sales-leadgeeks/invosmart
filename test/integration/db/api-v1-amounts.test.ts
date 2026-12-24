// API-INT-*: /api/v1 keeps speaking major units while the database stores
// minor units; requests written for the first release keep working.
// @covers: /api/v1/invoices, /api/v1/invoices/[id], /api/v1/clients (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST as createApiKey } from "@/app/api/workspaces/[id]/api-keys/route";
import { GET as listClients } from "@/app/api/v1/clients/route";
import { GET as listInvoices, POST as postInvoice } from "@/app/api/v1/invoices/route";
import { GET, PATCH } from "@/app/api/v1/invoices/[id]/route";
import { clearRateLimiters } from "@/lib/rate-limit";

import { createInvoice, createUserWithWorkspace, db, request, routeParams, signInAs, uid } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const connect = async () => {
  const workspace = await createUserWithWorkspace();
  signInAs(workspace.user);
  const id = workspace.organization.id;
  const response = await createApiKey(
    request(`/api/workspaces/${id}/api-keys`, {
      method: "POST",
      body: { name: "v1", scopes: ["invoices:read", "invoices:write", "clients:read"] },
    }),
    routeParams({ id }),
  );
  expect(response.status).toBe(201);
  signInAs(null);
  const authorization = `Bearer ${(await response.json()).data.token}`;
  return {
    ...workspace,
    post: (body: unknown) =>
      postInvoice(request("/api/v1/invoices", { method: "POST", body, headers: { authorization, "idempotency-key": uid() } }), routeParams({})),
    patch: (invoiceId: string, body: unknown) =>
      PATCH(request(`/api/v1/invoices/${invoiceId}`, { method: "PATCH", body, headers: { authorization } }), routeParams({ id: invoiceId })),
    get: (invoiceId: string) => GET(request(`/api/v1/invoices/${invoiceId}`, { headers: { authorization } }), routeParams({ id: invoiceId })),
    list: () => listInvoices(request("/api/v1/invoices", { headers: { authorization } }), routeParams({})),
    clients: () => listClients(request("/api/v1/clients", { headers: { authorization } }), routeParams({})),
  };
};

beforeEach(() => clearRateLimiters());

describe("API-INT-01 amounts", () => {
  it("accepts and returns cents in major units, stored exactly", async () => {
    const api = await connect();
    const response = await api.post({ client: "Acme", currency: "USD", items: [{ name: "Hour", qty: 3, price: 10.5 }], taxRate: 0.1 });
    expect(response.status).toBe(201);
    const { data } = await response.json();

    expect(data).toMatchObject({ currency: "USD", items: [{ name: "Hour", qty: 3, price: 10.5 }], subtotal: 31.5, tax: 3.15, total: 34.65 });
    expect(await db.invoice.findUniqueOrThrow({ where: { id: data.id } })).toMatchObject({ subtotal: 3_150, tax: 315, total: 3_465 });
    expect((await (await api.get(data.id)).json()).data.total).toBe(34.65);
    expect((await (await api.list()).json()).data[0].total).toBe(34.65);
  });

  it("keeps whole rupiah unchanged and uses the workspace taxes when taxRate is omitted", async () => {
    const api = await connect();
    await db.taxRate.create({ data: { organizationId: api.organization.id, name: "Tax", rateBps: 1_000, isDefault: true } });
    const { data } = await (await api.post({ client: "Acme", items: [{ name: "Work", qty: 2, price: 500_000 }] })).json();
    expect(data).toMatchObject({ currency: "IDR", subtotal: 1_000_000, tax: 100_000, total: 1_100_000, dueAt: null });
    expect((await (await api.post({ client: "Acme", items: [{ name: "Work", qty: 1, price: 100 }], taxRate: 0 })).json()).data.tax).toBe(0);
  });

  it("rejects more decimals than the currency has", async () => {
    const api = await connect();
    for (const [currency, price] of [["USD", 10.555], ["IDR", 10.5], ["JPY", 1.1]] as const) {
      const response = await api.post({ client: "Acme", currency, items: [{ name: "Work", qty: 1, price }] });
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("INVALID_REQUEST");
    }
  });

  it("changes one field without touching the others, and the currency without changing the visible numbers", async () => {
    const api = await connect();
    const { data } = await (await api.post({ client: "Acme", currency: "USD", items: [{ name: "Work", qty: 1, price: 20 }], taxRate: 0.1 })).json();

    expect((await (await api.patch(data.id, { notes: "Hi" })).json()).data).toMatchObject({ notes: "Hi", total: 22, currency: "USD" });
    expect((await (await api.patch(data.id, { currency: "JPY" })).json()).data).toMatchObject({ currency: "JPY", subtotal: 20, tax: 2, total: 22 });
    expect(await db.invoice.findUniqueOrThrow({ where: { id: data.id } })).toMatchObject({ currency: "JPY", total: 22 });
  });
});

describe("API-INT-02 client revenue", () => {
  it("reports revenue in the client's currency and every currency separately", async () => {
    const api = await connect();
    const owner = { userId: api.user.id, organizationId: api.organization.id };
    const client = await db.client.create({ data: { ...owner, name: "Acme", currency: "USD" } });
    const paid = { ...owner, clientId: client.id, status: "PAID" as const };
    await createInvoice({ ...paid, currency: "USD", total: 1_050 });
    await createInvoice({ ...paid, currency: "IDR", total: 500_000 });

    const { data } = await (await api.clients()).json();
    expect(data[0]).toMatchObject({ invoiceCount: 2, revenue: 10.5 });
    expect(data[0].revenueByCurrency).toEqual(
      expect.arrayContaining([{ currency: "USD", amount: 10.5 }, { currency: "IDR", amount: 500_000 }]),
    );
  });
});
