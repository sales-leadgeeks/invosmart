// TAX-INT-*, BRD-INT-*: workspace settings, branding and tax rates, and how they reach documents.
// @covers: /api/workspaces/[id], /api/workspaces/[id]/tax-rates, /api/workspaces/[id]/tax-rates/[rateId] (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST as postInvoice } from "@/app/api/invoices/route";
import { POST as postWorkspace } from "@/app/api/workspaces/route";
import { GET, PATCH } from "@/app/api/workspaces/[id]/route";
import { GET as listRates, POST as postRate } from "@/app/api/workspaces/[id]/tax-rates/route";
import { DELETE as deleteRate, PATCH as patchRate } from "@/app/api/workspaces/[id]/tax-rates/[rateId]/route";
import { documentRelations, issuerOf } from "@/lib/invoices/issuer";
import { clearRateLimiters } from "@/lib/rate-limit";
import { createUserWithPersonalWorkspace, type WorkspaceDatabase } from "@/lib/workspaces";

import { createUser, createUserWithWorkspace, db, request, routeParams, signInAs, uid, waitFor } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const base = (id: string) => `/api/workspaces/${id}`;
const patch = (id: string, body: unknown) => PATCH(request(base(id), { method: "PATCH", body }), routeParams({ id }));
const addRate = (id: string, body: unknown) =>
  postRate(request(`${base(id)}/tax-rates`, { method: "POST", body }), routeParams({ id }));
const changeRate = (id: string, rateId: string, body: unknown) =>
  patchRate(request(`${base(id)}/tax-rates/${rateId}`, { method: "PATCH", body }), routeParams({ id, rateId }));
const removeRate = (id: string, rateId: string) =>
  deleteRate(request(`${base(id)}/tax-rates/${rateId}`, { method: "DELETE" }), routeParams({ id, rateId }));
const newInvoice = async (overrides: Record<string, unknown> = {}) => {
  const body = { client: "PT Pajak", items: [{ name: "Work", qty: 1, price: 1_110_000 }], dueAt: null, ...overrides };
  const response = await postInvoice(request("/api/invoices", { method: "POST", body }), routeParams({}));
  expect(response.status).toBe(201);
  return (await response.json()).data;
};

beforeEach(() => clearRateLimiters());

describe("TAX-INT-01 defaults of new workspaces", () => {
  it("starts a personal workspace with PPN 11% and rupiah", async () => {
    const user = await createUserWithPersonalWorkspace(
      { name: "Ari", email: `int+${uid()}@invosmart.test`, password: null },
      db as unknown as WorkspaceDatabase,
    );
    signInAs({ id: user.id, email: user.email ?? "", name: "Ari" });
    const id = user.activeOrganizationId!;

    const { data } = await (await GET(request(base(id)), routeParams({ id }))).json();

    expect(data).toMatchObject({ defaultCurrency: "IDR", documentLocale: "id", timeZone: "Asia/Jakarta", taxInclusive: false });
    expect(data.taxRates).toEqual([expect.objectContaining({ name: "PPN", rateBps: 1_100, isDefault: true })]);
    expect(await newInvoice()).toMatchObject({ tax: 122_100, total: 1_232_100 });
  });

  it("starts a workspace in another currency without tax", async () => {
    const user = await createUser();
    signInAs(user);
    const response = await postWorkspace(request("/api/workspaces", { method: "POST", body: { name: "Studio", defaultCurrency: "USD" } }));
    const { data } = await response.json();
    expect(await db.taxRate.count({ where: { organizationId: data.id } })).toBe(0);
  });
});

describe("TAX-INT-02 tax rates on invoices", () => {
  it("applies several default rates, switches to inclusive prices and never changes existing invoices", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    expect(await newInvoice()).toMatchObject({ tax: 0, total: 1_110_000 });

    const ppn = (await (await addRate(organization.id, { name: "PPN", rateBps: 1_100, isDefault: true })).json()).data;
    expect((await addRate(organization.id, { name: "Service", rateBps: 500, isDefault: true })).status).toBe(201);
    const two = await newInvoice();
    expect(two).toMatchObject({ tax: 122_100 + 55_500, total: 1_287_600 });
    expect(two.taxes).toHaveLength(2);

    const list = await (await listRates(request(`${base(organization.id)}/tax-rates`), routeParams({ id: organization.id }))).json();
    const service = list.data.find((rate: { name: string }) => rate.name === "Service");
    expect((await removeRate(organization.id, service.id)).status).toBe(204);
    expect((await patch(organization.id, { taxInclusive: true })).status).toBe(200);
    expect(await newInvoice()).toMatchObject({ subtotal: 1_110_000, tax: 110_000, total: 1_110_000, taxInclusive: true });

    expect((await changeRate(organization.id, ppn.id, { rateBps: 1_200 })).status).toBe(200);
    const stored = await db.invoice.findUniqueOrThrow({ where: { id: two.id } });
    expect(stored).toMatchObject({ tax: two.tax, total: two.total, taxInclusive: false });
    expect(stored.taxes).toEqual(two.taxes);
  });

  it("limits the number of default rates to what an invoice can hold", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    for (let index = 0; index < 5; index += 1) {
      expect((await addRate(organization.id, { name: `Tax ${index}`, rateBps: 100, isDefault: true })).status).toBe(201);
    }
    const response = await addRate(organization.id, { name: "Tax 6", rateBps: 100, isDefault: true });
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("TOO_MANY_DEFAULT_TAXES");
  });

  it("keeps payment instructions and the hidden setup list, and treats blank text as not set", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    const read = async (body: unknown) => (await (await patch(organization.id, body)).json()).data;
    expect(await read({ paymentInstructions: " BCA 123\na.n. Rani " })).toMatchObject({ paymentInstructions: "BCA 123\na.n. Rani", setupSkipped: false });
    expect(await read({ paymentInstructions: "  ", setupSkipped: true })).toMatchObject({ paymentInstructions: null, setupSkipped: true });
    expect((await patch(organization.id, { paymentInstructions: "x".repeat(501) })).status).toBe(400);
  });

  it("rejects invalid settings and rates", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    for (const body of [{ timeZone: "Mars/Base" }, { defaultCurrency: "XXX" }, { name: " " }, { role: "OWNER" }, { email: "nope" }]) {
      expect((await patch(organization.id, body)).status).toBe(400);
    }
    for (const body of [{ name: "", rateBps: 100 }, { name: "PPN", rateBps: 11.5 }, { name: "PPN", rateBps: -1 }, { name: "PPN", rateBps: 1, organizationId: "x" }]) {
      expect((await addRate(organization.id, body)).status).toBe(400);
    }
  });

  it("records who changed a setting, from what to what", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    await patch(organization.id, { taxInclusive: true, address: "Jl. Merdeka 1" });
    const entry = await waitFor(() => db.auditLog.findFirst({ where: { tenantId: organization.id, action: "WORKSPACE_SETTINGS_UPDATE" } }));
    expect(entry).toMatchObject({
      userId: user.id,
      details: { changes: { taxInclusive: { from: false, to: true }, address: { from: null, to: "Jl. Merdeka 1" } } },
    });
  });
});

describe("BRD-INT-01 branding", () => {
  it("belongs to the workspace, so every member's documents and every manager's page agree", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    const branding = { logoUrl: "https://cdn.example.com/logo.png", primaryColor: "#1E3A8A", fontFamily: "serif" };

    const { data } = await (await patch(organization.id, branding)).json();
    expect(data).toMatchObject({ ...branding, primaryColor: "#1e3a8a" });

    const invoice = await newInvoice();
    const document = await db.invoice.findUniqueOrThrow({ where: { id: invoice.id }, include: documentRelations });
    expect(issuerOf(document)).toMatchObject({ logoUrl: branding.logoUrl, color: "#1e3a8a", font: "serif" });

    expect((await (await patch(organization.id, { logoUrl: null })).json()).data.logoUrl).toBeNull();
  });

  it("refuses logos the server must not fetch, and unknown colors and fonts", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    for (const body of [
      { logoUrl: "http://cdn.example.com/logo.png" },
      { logoUrl: "https://169.254.169.254/latest" },
      { logoUrl: "https://localhost/logo.png" },
      { logoUrl: "javascript:alert(1)" },
      { primaryColor: "blue" },
      { primaryColor: null },
      { fontFamily: "comic" },
    ]) {
      expect((await patch(organization.id, body)).status, JSON.stringify(body)).toBe(400);
    }
  });
});

describe("TAX-INT-03 access", () => {
  it("needs manage_workspace to write and membership to read", async () => {
    const owner = await createUserWithWorkspace();
    const id = owner.organization.id;
    signInAs(owner.user);
    const rate = (await (await addRate(id, { name: "PPN", rateBps: 1_100 })).json()).data;
    const writes = () => [patch(id, { name: "Hijacked" }), addRate(id, { name: "x", rateBps: 1 }), changeRate(id, rate.id, { rateBps: 1 }), removeRate(id, rate.id)];
    const reads = () => [GET(request(base(id)), routeParams({ id })), listRates(request(`${base(id)}/tax-rates`), routeParams({ id }))];
    const statuses = async (calls: Promise<Response>[]) => (await Promise.all(calls)).map((response) => response.status);

    for (const role of ["MEMBER", "VIEWER"] as const) {
      const member = await createUser();
      await db.membership.create({ data: { organizationId: id, userId: member.id, role } });
      signInAs(member);
      expect(await statuses(reads())).toEqual([200, 200]);
      expect(await statuses(writes())).toEqual([403, 403, 403, 403]);
    }

    const stranger = await createUserWithWorkspace();
    signInAs(stranger.user);
    expect(await statuses([...reads(), ...writes()])).toEqual(Array(6).fill(404));
    // A rate id of another workspace does not work through the own workspace either.
    expect((await changeRate(stranger.organization.id, rate.id, { rateBps: 1 })).status).toBe(404);
    expect((await removeRate(stranger.organization.id, rate.id)).status).toBe(404);

    signInAs(null);
    expect(await statuses([...reads(), ...writes()])).toEqual(Array(6).fill(401));
    expect(await db.taxRate.findUniqueOrThrow({ where: { id: rate.id } })).toMatchObject({ rateBps: 1_100, archivedAt: null });
  });
});
