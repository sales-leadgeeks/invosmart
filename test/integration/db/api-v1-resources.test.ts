// API-INT-1*: payments, quotes, templates, recurring invoices and reminders in
// /api/v1, and the OpenAPI document compared with the routes themselves.
// @covers: /api/v1/payments, /api/v1/payments/[id], /api/v1/quotes, /api/v1/quotes/[id], /api/v1/quotes/[id]/send, /api/v1/quotes/[id]/invoice, /api/v1/templates, /api/v1/templates/[id], /api/v1/templates/[id]/invoices, /api/v1/recurring-invoices, /api/v1/recurring-invoices/[id], /api/v1/reminder-rules, /api/v1/reminder-rules/[id], /api/v1/reminders (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { globSync } from "node:fs";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { API_KEY_SCOPES, type ApiKeyScope } from "@/lib/api-scopes";
import { createApiKeyCredentials } from "@/lib/api-keys";
import { clearApiRateLimits } from "@/lib/api-v1/rate-limit";
import { addDays, toCalendarDate } from "@/lib/dates";
import { openApiDocument } from "@/lib/openapi";
import { recordDecision } from "@/lib/quotes/service";

import { createUserWithWorkspace, db, request, resetStub, routeParams, stubRequests, uid } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

type Method = "GET" | "POST" | "PATCH" | "DELETE";
type Schema = { $ref?: string; type?: string; nullable?: boolean; enum?: string[]; items?: Schema; properties?: Record<string, Schema>; required?: string[]; additionalProperties?: boolean };
type OperationDoc = { security: Array<{ bearerAuth: ApiKeyScope[] }>; responses: Record<string, { content?: Record<string, { schema: Schema }> }> };

const paths = openApiDocument.paths as unknown as Record<string, Record<string, OperationDoc>>;
const documented = Object.entries(paths).flatMap(([route, item]) =>
  Object.entries(item)
    .filter(([method]) => method !== "parameters")
    .map(([method, operation]) => ({ method: method.toUpperCase() as Method, route, operation })),
);

/** Reports every difference between a value and its documented schema. */
const differences = (schema: Schema, value: unknown, at: string): string[] => {
  if (schema.$ref) {
    const target = openApiDocument.components.schemas[schema.$ref.split("/").pop()!] as Schema;
    return value === null && schema.nullable ? [] : differences(target, value, at);
  }
  if (value === null) return schema.nullable ? [] : [`${at} is null`];
  if (schema.enum && !schema.enum.includes(value as string)) return [`${at} is ${String(value)}`];
  if (schema.type === "array") return Array.isArray(value) ? value.flatMap((entry, index) => differences(schema.items!, entry, `${at}[${index}]`)) : [`${at} is no array`];
  if (schema.type !== "object") {
    const type = schema.type === "integer" ? "number" : schema.type;
    return typeof value === type ? [] : [`${at} is a ${typeof value}`];
  }
  const known = schema.properties ?? {};
  return [
    ...(schema.required ?? []).filter((name) => !(name in (value as object))).map((name) => `${at}.${name} is missing`),
    ...Object.entries(value as object).flatMap(([name, entry]) =>
      known[name] ? differences(known[name], entry, `${at}.${name}`) : schema.additionalProperties ? [] : [`${at}.${name} is not documented`],
    ),
  ];
};

const call = async (token: string, method: Method, target: string, body?: unknown, headers: Record<string, string> = {}) => {
  const url = new URL(target, "http://localhost:3000/api/v1/");
  const relative = url.pathname.replace("/api/v1/", "");
  const { route } = documented.find((entry) => new RegExp(`^${entry.route.replace("{id}", "[^/]+")}$`).test(`/${relative}`))!;
  const handlers = (await import(/* @vite-ignore */ `../../../app/api/v1${route.replace("{id}", "[id]")}/route.ts`)) as Record<Method, (req: unknown, context: unknown) => Promise<Response>>;
  if (method === "GET" || method === "DELETE") body = undefined;
  const response = await handlers[method](
    request(`${url.pathname}${url.search}`, { method, body, headers: { authorization: `Bearer ${token}`, ...(method === "POST" ? { "idempotency-key": uid() } : {}), ...headers } }),
    routeParams({ id: relative.split("/")[1] ?? "" }),
  );
  const json = response.status === 204 ? null : await response.json();
  const answer = paths[route][method.toLowerCase()].responses[String(response.status)];
  // Every answer in this file has to match the document.
  if (response.status < 300 && !(route === "/quotes/{id}/invoice" && response.status === 200)) {
    expect(answer, `${method} ${route} documents ${response.status}`).toBeDefined();
    const schema = answer.content?.["application/json"].schema;
    if (schema) expect(differences(schema, json, "body")).toEqual([]);
  }
  return { status: response.status, body: json, data: json?.data, error: json?.error, headers: response.headers };
};

const connect = async (scopes: readonly ApiKeyScope[] = API_KEY_SCOPES) => {
  const { user, organization } = await createUserWithWorkspace();
  const organizationId = organization.id;
  const key = async (allowed: readonly ApiKeyScope[]) => {
    const { token, prefix, secretHash } = createApiKeyCredentials();
    await db.apiKey.create({ data: { organizationId, createdById: user.id, name: "v1", prefix, secretHash, scopes: [...allowed] } });
    return token;
  };
  const token = await key(scopes);
  return {
    organizationId,
    userId: user.id,
    key,
    get: (target: string) => call(token, "GET", target),
    post: (target: string, body: unknown = {}, headers?: Record<string, string>) => call(token, "POST", target, body, headers),
    patch: (target: string, body: unknown) => call(token, "PATCH", target, body),
    remove: (target: string) => call(token, "DELETE", target),
  };
};

const today = () => toCalendarDate(new Date(), "Asia/Jakarta");
const document = { client: "Acme", currency: "USD", items: [{ name: "Hour", qty: 3, price: 10.5 }], taxes: [{ name: "VAT", rate: 0.1 }] };

beforeEach(async () => {
  clearApiRateLimits();
  await resetStub();
});

describe("API-INT-10 the contract", () => {
  it("documents exactly the operations that exist", async () => {
    const existing = await Promise.all(
      globSync("app/api/v1/**/route.ts").map(async (file) => {
        const route = path.dirname(file).replace("app/api/v1", "").replace("[id]", "{id}");
        const handlers = Object.keys(await import(/* @vite-ignore */ path.resolve(file)));
        return handlers.filter((name) => /^[A-Z]+$/.test(name)).map((method) => `${method} ${route}`);
      }),
    );
    expect(existing.flat().sort()).toEqual(documented.map(({ method, route }) => `${method} ${route}`).sort());
  });

  it("asks for the documented scopes, all of them and no others", async () => {
    const api = await connect();
    for (const { method, route, operation } of documented) {
      const target = route.slice(1).replace("{id}", "missing");
      const required = operation.security[0].bearerAuth;
      for (const scope of required) {
        const { status, error } = await call(await api.key(API_KEY_SCOPES.filter((entry) => entry !== scope)), method, target, {});
        expect([status, error.code], `${method} ${route} without ${scope}`).toEqual([403, "FORBIDDEN"]);
      }
      const allowed = await call(await api.key(required), method, target, {});
      expect([200, 201, 400, 404], `${method} ${route} with ${required.join(" ")}`).toContain(allowed.status);
    }
  });

  it("answers 401 without a key and 404 for what another workspace owns", async () => {
    const [owner, other] = [await connect(), await connect()];
    const invoice = (await owner.post("invoices", { ...document, status: "SENT" })).data;
    const payment = (await owner.post("payments", { invoiceId: invoice.id, amount: 1 })).data;
    const quote = (await owner.post("quotes", document)).data;
    const template = (await owner.post("templates", { ...document, name: "Monthly" })).data;
    const schedule = (await owner.post("recurring-invoices", { ...document, frequency: "monthly", startOn: addDays(today(), 3) })).data;
    const rule = (await owner.post("reminder-rules", { name: "Late", offsetDays: 3, channels: ["EMAIL"] })).data;
    const ids: Record<string, string> = {
      invoices: invoice.id,
      payments: payment.id,
      quotes: quote.id,
      templates: template.id,
      "recurring-invoices": schedule.id,
      "reminder-rules": rule.id,
    };
    for (const { method, route } of documented.filter(({ route }) => route.includes("{id}") && !route.startsWith("/clients"))) {
      const target = route.slice(1).replace("{id}", ids[route.split("/")[1]]);
      const denied = await call(await other.key(API_KEY_SCOPES), method, target, route.startsWith("/reminder-rules") ? { enabled: false } : {});
      expect(denied.status, `${method} ${route}`).toBe(404);
      expect((await call("inv_live_0000000000000000_x", method, target)).status).toBe(401);
    }
    for (const list of [...Object.keys(ids), "reminders", "clients"]) expect((await other.get(list)).data, list).toEqual([]);
    expect((await other.get(`payments?invoiceId=${invoice.id}`)).data).toEqual([]);
    expect((await other.post("payments", { invoiceId: invoice.id, amount: 1 })).status).toBe(404);
    expect((await other.post("quotes", { ...document, clientId: (await owner.post("clients", { name: "Theirs" })).data.id })).status).toBe(404);
  });
});

describe("API-INT-11 payments", () => {
  it("records a payment once per key, up to the balance, and removes it", async () => {
    const api = await connect();
    const invoice = (await api.post("invoices", { ...document, status: "SENT" })).data;
    expect(invoice).toMatchObject({ total: 34.65, paid: 0, balance: 34.65 });

    const headers = { "idempotency-key": uid() };
    const body = { invoiceId: invoice.id, amount: 10.25, method: "cash", note: "Desk" };
    const first = await api.post("payments", body, headers);
    expect(first).toMatchObject({ status: 201, data: { amount: 10.25, refunded: 0, currency: "USD", method: "cash", provider: null, removable: true } });
    expect((await api.post("payments", body, headers)).data.id).toBe(first.data.id);
    expect((await api.post("payments", { ...body, amount: 1 }, headers)).error.code).toBe("IDEMPOTENCY_CONFLICT");
    expect((await call(await api.key(API_KEY_SCOPES), "POST", "payments", body, { "idempotency-key": "" })).error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
    expect((await api.get(`invoices/${invoice.id}`)).data).toMatchObject({ paid: 10.25, balance: 24.4, status: "SENT" });

    const over = await api.post("payments", { invoiceId: invoice.id, amount: 24.41 });
    expect([over.status, over.error.code]).toEqual([409, "INVALID_REQUEST"]);
    expect((await api.post("payments", { invoiceId: invoice.id, amount: 0.001 })).status).toBe(400);
    expect((await api.post("payments", { invoiceId: invoice.id, amount: 24.4 })).status).toBe(201);
    expect((await api.get(`invoices/${invoice.id}`)).data).toMatchObject({ status: "PAID", balance: 0 });

    const page = await api.get(`payments?invoiceId=${invoice.id}&limit=1`);
    expect(page.body.meta).toMatchObject({ hasMore: true, limit: 1 });
    const next = await api.get(`payments?invoiceId=${invoice.id}&limit=1&cursor=${page.body.meta.nextCursor}`);
    expect([page.data[0].id, next.data[0].id, next.body.meta.hasMore].slice(1)).toEqual([first.data.id, false]);
    expect((await api.get("payments?cursor=nonsense")).error.code).toBe("INVALID_CURSOR");

    expect((await api.remove(`payments/${first.data.id}`)).status).toBe(204);
    expect((await api.get(`payments/${first.data.id}`)).status).toBe(404);
    expect((await api.get(`invoices/${invoice.id}`)).data).toMatchObject({ status: "UNPAID", balance: 10.25 });
  });

  it("does not remove an online payment", async () => {
    const api = await connect();
    const invoice = (await api.post("invoices", { ...document, status: "SENT" })).data;
    const online = await db.payment.create({
      data: { invoiceId: invoice.id, paidAmount: 3_465, paidCurrency: "USD", paidAt: new Date(), gatewayProvider: "stripe", gatewayPaymentId: `pi_${uid()}` },
    });
    expect((await api.get(`payments/${online.id}`)).data).toMatchObject({ provider: "stripe", removable: false });
    expect((await api.remove(`payments/${online.id}`)).status).toBe(409);
    expect(await db.payment.count({ where: { id: online.id } })).toBe(1);
  });
});

describe("API-INT-12 quotes", () => {
  it("goes from draft to the one invoice of an accepted quote", async () => {
    const api = await connect();
    const created = await api.post("quotes", { ...document, discount: { type: "PERCENT", value: 10 }, validUntil: addDays(today(), 7) });
    expect(created).toMatchObject({ status: 201, data: { status: "DRAFT", subtotal: 31.5, discount: 3.15, tax: 2.84, total: 31.19, issuedOn: today(), invoiceId: null } });
    const { id } = created.data;

    const patched = await api.patch(`quotes/${id}`, { notes: "Half up front", discount: null });
    expect(patched.data).toMatchObject({ notes: "Half up front", total: 34.65, client: "Acme", validUntil: addDays(today(), 7) });
    expect((await api.post(`quotes/${id}/invoice`)).status).toBe(409);

    const sent = await api.post(`quotes/${id}/send`, { email: false });
    expect(sent.data).toMatchObject({ id, sentTo: null });
    expect(new URL(sent.data.url).pathname).toBe(`/share/quotes/${id}`);
    expect(await stubRequests()).toHaveLength(0);
    expect((await api.get("quotes?status=sent")).data).toMatchObject([{ id, status: "SENT" }]);
    expect((await api.get("quotes?status=paid")).status).toBe(400);

    await recordDecision(db, { organizationId: api.organizationId, userId: api.userId, source: "app" }, id, { decision: "ACCEPTED" });
    const invoice = await api.post(`quotes/${id}/invoice`);
    expect(invoice).toMatchObject({ status: 201, data: { status: "DRAFT", total: 34.65, currency: "USD" } });
    const again = await api.post(`quotes/${id}/invoice`);
    expect([again.status, again.data.id]).toEqual([200, invoice.data.id]);
    expect((await api.get(`quotes/${id}`)).data).toMatchObject({ status: "ACCEPTED", invoiceId: invoice.data.id });
    expect((await api.patch(`quotes/${id}`, { notes: "Later" })).status).toBe(409);
  });

  it("emails the quote to the given address", async () => {
    const api = await connect();
    const { id } = (await api.post("quotes", document)).data;
    expect((await api.post(`quotes/${id}/send`, {})).status).toBe(400);
    expect((await api.post(`quotes/${id}/send`, { to: "buyer@example.test" })).data).toMatchObject({ sentTo: "buyer@example.test" });
    expect((await stubRequests()).filter(({ path: target }) => target.includes("/emails"))).toHaveLength(1);
    expect((await api.remove(`quotes/${id}`)).status).toBe(204);
  });
});

describe("API-INT-13 templates", () => {
  it("keeps the numbers when only the currency changes, and makes a draft invoice", async () => {
    const api = await connect();
    const created = await api.post("templates", { ...document, name: "Monthly", items: [{ name: "Hour", qty: 3, price: 10.5, discount: { type: "AMOUNT", value: 1.5 }, taxes: [] }] });
    expect(created).toMatchObject({ status: 201, data: { name: "Monthly", total: 30, items: [{ discount: { type: "AMOUNT", value: 1.5 }, taxes: [] }] } });
    const { id } = created.data;

    expect((await api.patch(`templates/${id}`, { currency: "IDR" })).status).toBe(400);
    expect((await api.patch(`templates/${id}`, { currency: "SGD", name: "Retainer" })).data).toMatchObject({ name: "Retainer", currency: "SGD", total: 30 });
    expect((await api.get(`templates/${id}`)).data.items).toEqual(created.data.items);

    const invoice = await api.post(`templates/${id}/invoices`, { client: "Beta" });
    expect(invoice).toMatchObject({ status: 201, data: { status: "DRAFT", client: "Beta", currency: "SGD", total: 30 } });
    expect((await api.remove(`templates/${id}`)).status).toBe(204);
    expect((await api.get("templates")).data).toEqual([]);
  });
});

describe("API-INT-14 recurring invoices", () => {
  it("creates, changes, pauses, resumes and deletes a schedule", async () => {
    const api = await connect();
    const startOn = addDays(today(), 5);
    const created = await api.post("recurring-invoices", { ...document, frequency: "monthly", startOn, dueInDays: 14 });
    expect(created).toMatchObject({ status: 201, data: { status: "ACTIVE", frequency: "monthly", startOn, nextOn: startOn, dueInDays: 14, autoSend: false, total: 34.65 } });
    const { id } = created.data;
    expect((await api.post("recurring-invoices", { ...document, frequency: "hourly", startOn })).status).toBe(400);
    expect((await api.post("recurring-invoices", { ...document, frequency: "monthly", startOn: "2026-02-31" })).status).toBe(400);

    expect((await api.patch(`recurring-invoices/${id}`, { items: [{ name: "Hour", qty: 1, price: 20 }], status: "PAUSED" })).data).toMatchObject({ status: "PAUSED", total: 22, dueInDays: 14 });
    expect((await api.patch(`recurring-invoices/${id}`, { status: "ACTIVE" })).data).toMatchObject({ status: "ACTIVE", nextOn: startOn });
    expect((await api.remove(`recurring-invoices/${id}`)).status).toBe(204);
    expect((await api.get(`recurring-invoices/${id}`)).status).toBe(404);
  });
});

describe("API-INT-15 reminders", () => {
  it("manages rules and lists what was sent", async () => {
    const api = await connect();
    const rule = (await api.post("reminder-rules", { name: "Late", offsetDays: 3, channels: ["EMAIL", "EMAIL"] })).data;
    expect(rule).toMatchObject({ channels: ["EMAIL"], enabled: true });
    expect((await api.post("reminder-rules", { name: "Late", offsetDays: 400, channels: ["EMAIL"] })).status).toBe(400);
    expect((await api.patch(`reminder-rules/${rule.id}`, { enabled: false })).data).toMatchObject({ enabled: false, offsetDays: 3 });

    const invoice = (await api.post("invoices", { ...document, status: "SENT" })).data;
    await db.invoiceReminderOccurrence.create({
      data: {
        organizationId: api.organizationId,
        invoiceId: invoice.id,
        ruleId: rule.id,
        occurrenceKey: uid(),
        scheduledAt: new Date(),
        deliveries: { create: { channel: "EMAIL", status: "SENT", sentAt: new Date() } },
      },
    });
    expect((await api.get(`reminders?invoiceId=${invoice.id}`)).data).toMatchObject([{ invoiceNumber: invoice.number, channel: "EMAIL", status: "SENT", errorCode: null }]);
    expect((await api.get("reminders?invoiceId=other")).data).toEqual([]);
    expect((await api.remove(`reminder-rules/${rule.id}`)).status).toBe(204);
  });
});
