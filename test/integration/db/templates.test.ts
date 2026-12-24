// TPL-INT-*: invoice templates against a real database.
// @covers: /api/invoices/templates, /api/invoices/templates/[id], /api/invoices/templates/[id]/instantiate (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as listTemplates, POST as postTemplate } from "@/app/api/invoices/templates/route";
import { DELETE, GET, PUT } from "@/app/api/invoices/templates/[id]/route";
import { POST as instantiate } from "@/app/api/invoices/templates/[id]/instantiate/route";
import { clearRateLimiters } from "@/lib/rate-limit";

import { createInvoice, createUserWithWorkspace, db, request, routeParams, signInAs } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const path = "/api/invoices/templates";
const content = {
  name: "Monthly retainer",
  client: "PT Maju Bersama",
  items: [{ name: "Development", qty: 2, price: 1_000_000 }],
  taxes: [{ name: "PPN", rateBps: 1_100 }],
  currency: "IDR",
};
const post = (body: unknown) => postTemplate(request(path, { method: "POST", body }), routeParams({}));
const one = (id: string) => routeParams({ id });
const instantiateTemplate = (id: string, body?: unknown) =>
  instantiate(request(`${path}/${id}/instantiate`, { method: "POST", body }), one(id));
const create = async (overrides: Record<string, unknown> = {}) => {
  const response = await post({ ...content, ...overrides });
  expect(response.status).toBe(201);
  return (await response.json()).data;
};

beforeEach(() => clearRateLimiters());

describe("TPL-INT-01 templates", () => {
  it("requires a session", async () => {
    signInAs(null);
    expect((await listTemplates(request(path), routeParams({}))).status).toBe(401);
    expect((await post(content)).status).toBe(401);
  });

  it("creates from content, computes the amounts and lists newest first", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    const first = await create();
    const second = await create({ name: "Consulting", currency: "USD", items: [{ name: "Hour", qty: 1, price: 10_050 }], taxes: [] });

    expect(first).toMatchObject({ subtotal: 2_000_000, tax: 220_000, total: 2_220_000, organizationId: organization.id });
    expect(second).toMatchObject({ currency: "USD", total: 10_050 });
    const list = await (await listTemplates(request(path), routeParams({}))).json();
    expect(list.data.map((template: { id: string }) => template.id)).toEqual([second.id, first.id]);
  });

  it("asks for a client and items unless it copies an invoice", async () => {
    const { user } = await createUserWithWorkspace();
    signInAs(user);
    const response = await post({ name: "Empty" });
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("TEMPLATE_CONTENT_REQUIRED");
  });

  it("copies an invoice of the same workspace only", async () => {
    const { user, organization } = await createUserWithWorkspace();
    signInAs(user);
    const invoice = await createInvoice({ userId: user.id, organizationId: organization.id, total: 5_000_000, client: "PT Asal" });
    expect(await create({ name: "From invoice", invoiceId: invoice.id, client: undefined, items: undefined, taxes: undefined })).toMatchObject({
      name: "From invoice",
      client: "PT Asal",
      subtotal: 5_000_000,
      total: 5_000_000,
    });

    const stranger = await createUserWithWorkspace();
    signInAs(stranger.user);
    expect((await post({ name: "Stolen", invoiceId: invoice.id })).status).toBe(404);
  });

  it("recomputes the amounts when the items change and keeps them when only the name does", async () => {
    const { user } = await createUserWithWorkspace();
    signInAs(user);
    const template = await create();
    const put = async (body: unknown) =>
      (await (await PUT(request(`${path}/${template.id}`, { method: "PUT", body }), one(template.id))).json()).data;

    expect(await put({ name: "Renamed" })).toMatchObject({ name: "Renamed", total: 2_220_000 });
    expect(await put({ items: [{ name: "Updated", qty: 2, price: 5_000_000 }] })).toMatchObject({
      name: "Renamed",
      subtotal: 10_000_000,
      tax: 1_100_000,
      total: 11_100_000,
    });
  });

  it("creates numbered draft invoices, with an empty body, overrides, and a clear error for bad JSON", async () => {
    const { user } = await createUserWithWorkspace();
    signInAs(user);
    const template = await create({ currency: "USD", items: [{ name: "Hour", qty: 1, price: 10_050 }], taxes: [], notes: "Thanks" });

    const first = (await (await instantiateTemplate(template.id)).json()).data;
    const second = (await (await instantiateTemplate(template.id, { client: "Other", dueAt: "2030-01-31T00:00:00.000Z", notes: null })).json()).data;

    expect(first).toMatchObject({ status: "DRAFT", currency: "USD", total: 10_050, client: content.client, notes: "Thanks" });
    expect(second).toMatchObject({ client: "Other", dueAt: "2030-01-31T00:00:00.000Z", notes: null });
    expect([first.number, second.number].map((number) => number.slice(-3))).toEqual(["001", "002"]);
    const invalid = await instantiateTemplate(template.id, "{not json");
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).code).toBe("INVALID_JSON");
  });

  it("is invisible to other workspaces and read-only for viewers", async () => {
    const owner = await createUserWithWorkspace();
    signInAs(owner.user);
    const template = await create();
    const viewer = await createUserWithWorkspace();
    await db.membership.create({ data: { organizationId: owner.organization.id, userId: viewer.user.id, role: "VIEWER" } });
    signInAs(viewer.user);
    const calls = (query = "") => [
      GET(request(`${path}/${template.id}${query}`), one(template.id)),
      PUT(request(`${path}/${template.id}${query}`, { method: "PUT", body: { name: "x" } }), one(template.id)),
      instantiate(request(`${path}/${template.id}/instantiate${query}`, { method: "POST" }), one(template.id)),
      DELETE(request(`${path}/${template.id}${query}`, { method: "DELETE" }), one(template.id)),
    ];

    expect((await Promise.all(calls())).map((response) => response.status)).toEqual([404, 404, 404, 404]);
    expect((await Promise.all(calls(`?organizationId=${owner.organization.id}`))).map((response) => response.status)).toEqual([200, 403, 403, 403]);
    expect((await db.invoiceTemplate.findUniqueOrThrow({ where: { id: template.id } })).name).toBe(content.name);
  });

  it("deletes a template and keeps the invoices made from it", async () => {
    const { user } = await createUserWithWorkspace();
    signInAs(user);
    const template = await create();
    const invoice = (await (await instantiateTemplate(template.id)).json()).data;

    expect((await DELETE(request(`${path}/${template.id}`, { method: "DELETE" }), one(template.id))).status).toBe(200);
    expect((await GET(request(`${path}/${template.id}`), one(template.id))).status).toBe(404);
    expect(await db.invoice.findUnique({ where: { id: invoice.id } })).not.toBeNull();
  });
});
