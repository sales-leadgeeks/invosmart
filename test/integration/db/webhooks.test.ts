// HOOK-INT-*: outbound webhooks from the event to the customer's server.
// @covers: /api/workspaces/[id]/webhooks, /api/workspaces/[id]/webhooks/[endpointId], /api/workspaces/[id]/webhooks/[endpointId]/secret, /api/workspaces/[id]/webhooks/[endpointId]/test, /api/workspaces/[id]/webhooks/[endpointId]/deliveries, /api/workspaces/[id]/webhooks/[endpointId]/deliveries/[deliveryId]/retry, /api/cron/webhooks (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { Resend } from "resend";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as cron } from "@/app/api/cron/webhooks/route";
import { GET as list, POST } from "@/app/api/workspaces/[id]/webhooks/route";
import { DELETE, PUT } from "@/app/api/workspaces/[id]/webhooks/[endpointId]/route";
import { GET as deliveries } from "@/app/api/workspaces/[id]/webhooks/[endpointId]/deliveries/route";
import { POST as retry } from "@/app/api/workspaces/[id]/webhooks/[endpointId]/deliveries/[deliveryId]/retry/route";
import { POST as rotate } from "@/app/api/workspaces/[id]/webhooks/[endpointId]/secret/route";
import { POST as test } from "@/app/api/workspaces/[id]/webhooks/[endpointId]/test/route";
import { createInvoice as createInvoiceService, updateInvoice } from "@/lib/invoices/service";
import { clearRateLimiters } from "@/lib/rate-limit";
import { dispatchWebhooks, MAX_ATTEMPTS } from "@/lib/webhooks/dispatch";
import { WEBHOOK_EVENTS } from "@/lib/webhooks/events";

import { createMember, createUserWithWorkspace, db, forceStubStatus, request, resetStub, routeParams, signInAs, signOut, stubRequests, stubUrl, uid } from "./harness/fixtures";
import { E2E_SECRETS } from "../../e2e/playwright.env";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const path = (id: string, rest = "") => `/api/workspaces/${id}/webhooks${rest}`;
const received = async (hook: string) => (await stubRequests()).filter((entry) => entry.path === hook);

const workspace = async () => {
  const context = await createUserWithWorkspace();
  signInAs(context.user);
  const actor = { organizationId: context.organization.id, userId: context.user.id, source: "app" };
  return { ...context, id: context.organization.id, actor };
};
const endpoint = async (organizationId: string, overrides: Record<string, unknown> = {}) => {
  const hook = `/hooks/${uid()}`;
  const response = await POST(request(path(organizationId), { method: "POST", body: { url: `${stubUrl()}${hook}`, events: [...WEBHOOK_EVENTS], ...overrides } }), routeParams({ id: organizationId }));
  expect(response.status).toBe(201);
  const { data } = await response.json();
  return { ...(data as { id: string; secret: string }), hook };
};
const issue = (actor: Awaited<ReturnType<typeof workspace>>["actor"], total = 10_050) =>
  createInvoiceService(db, actor, { client: "Acme", currency: "USD", items: [{ name: "Work", qty: 1, price: total }], taxes: [], dueAt: null, status: "SENT" });

/** Verifies like a customer would: with a Standard Webhooks library, here the one inside the Resend SDK. */
const verify = (secret: string, entry: { headers: Record<string, string | string[] | undefined>; body: string }) =>
  new Resend("unused").webhooks.verify({
    webhookSecret: secret,
    payload: entry.body,
    headers: { id: String(entry.headers["webhook-id"]), timestamp: String(entry.headers["webhook-timestamp"]), signature: String(entry.headers["webhook-signature"]) },
  }) as unknown as { type: string; data: Record<string, Record<string, unknown>> };

beforeEach(async () => {
  clearRateLimiters();
  await resetStub();
  // Endpoints of earlier tests must not take part in later runs.
  await db.webhookEndpoint.deleteMany({});
});
afterEach(() => vi.unstubAllEnvs());

describe("HOOK-INT-01 from event to delivery", () => {
  it("sends the events of an invoice once, signed, with amounts in major units", async () => {
    const { id, actor } = await workspace();
    const { secret, hook } = await endpoint(id);
    const invoice = await issue(actor);
    await updateInvoice(db, actor, invoice.id, { status: "PAID" });

    await Promise.all([dispatchWebhooks(db), dispatchWebhooks(db), dispatchWebhooks(db)]);
    await dispatchWebhooks(db);

    const requests = await received(hook);
    const events = requests.map((entry) => verify(secret, entry));
    expect(events.map(({ type }) => type).sort()).toEqual(["invoice.created", "invoice.issued", "invoice.paid", "payment.recorded"]);
    const paid = events.find(({ type }) => type === "invoice.paid")!;
    expect(paid.data.invoice).toMatchObject({ id: invoice.id, number: invoice.number, status: "PAID", currency: "USD", total: 100.5, paid: 100.5, balance: 0 });
    expect(events.find(({ type }) => type === "payment.recorded")!.data.payment).toEqual({ amount: 100.5, method: "other" });
    expect(new Set(requests.map(({ headers }) => headers["webhook-id"])).size).toBe(4);
  });

  it("queues nothing when the change is rolled back, and only subscribed events otherwise", async () => {
    const { id, actor } = await workspace();
    const { id: endpointId } = await endpoint(id, { events: ["invoice.voided"] });
    await issue(actor);
    await expect(
      db.$transaction(async (tx) => {
        const { recordInvoiceEvent } = await import("@/lib/invoices/events");
        await recordInvoiceEvent(tx, await tx.invoice.findFirstOrThrow({ where: { organizationId: id } }), "VOIDED", { reason: "x" });
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await db.webhookDelivery.count({ where: { endpointId } })).toBe(0);
  });

  it("never sends one workspace's events to another's endpoint", async () => {
    const other = await workspace();
    const { hook } = await endpoint(other.id);
    const { actor } = await workspace();
    await issue(actor);
    await dispatchWebhooks(db);
    expect(await received(hook)).toHaveLength(0);
  });
});

describe("HOOK-INT-04 many deliveries", () => {
  it("takes turns between workspaces, and keeps going until nothing is due", async () => {
    const [busy, quiet] = [await workspace(), await workspace()];
    signInAs(busy.user);
    const many = await endpoint(busy.id);
    signInAs(quiet.user);
    const few = await endpoint(quiet.id);
    for (let index = 0; index < 6; index += 1) await issue(busy.actor);
    await issue(quiet.actor);

    expect(await dispatchWebhooks(db, { limit: 4 })).toMatchObject({ succeeded: 4 });
    expect(await received(few.hook)).toHaveLength(2);
    expect(await received(many.hook)).toHaveLength(2);
    expect(await dispatchWebhooks(db, { limit: 4, budgetMs: 10_000 })).toMatchObject({ succeeded: 10 });
    expect(await received(many.hook)).toHaveLength(12);
  });
});

describe("HOOK-INT-02 failure", () => {
  it("retries with growing waits and the same id, then succeeds", async () => {
    const { id, actor } = await workspace();
    const { hook } = await endpoint(id, { events: ["invoice.issued"] });
    await issue(actor);
    await forceStubStatus(hook, 500, 2);
    const now = Date.now();
    expect(await dispatchWebhooks(db, { now: new Date(now + 1_000) })).toMatchObject({ claimed: 1, retried: 1 });
    // Too early for the second attempt.
    expect((await dispatchWebhooks(db, { now: new Date(now + 30_000) })).claimed).toBe(0);
    expect((await dispatchWebhooks(db, { now: new Date(now + 2 * MINUTE) })).retried).toBe(1);
    expect((await dispatchWebhooks(db, { now: new Date(now + 4 * MINUTE) })).claimed).toBe(0);
    expect((await dispatchWebhooks(db, { now: new Date(now + 9 * MINUTE) })).succeeded).toBe(1);
    const requests = await received(hook);
    expect(requests).toHaveLength(3);
    expect(new Set(requests.map(({ headers }) => headers["webhook-id"])).size).toBe(1);
  });

  it("gives up after the last attempt, turns the endpoint off and tells the managers", async () => {
    const { id, actor, user } = await workspace();
    const member = await createMember(id, "MEMBER");
    const { id: endpointId, hook } = await endpoint(id, { events: ["invoice.issued"] });
    await issue(actor);
    await forceStubStatus(hook, 500, 50);
    let now = Date.now() + 1_000;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      await dispatchWebhooks(db, { now: new Date(now) });
      now += 28 * HOUR;
    }
    expect(await db.webhookDelivery.findFirst({ where: { endpointId } })).toMatchObject({ status: "FAILED", attempts: MAX_ATTEMPTS, lastStatus: 500, nextAttemptAt: null });
    expect(await db.webhookEndpoint.findUnique({ where: { id: endpointId } })).toMatchObject({ enabled: false, disabledReason: "failing" });
    const notified = await db.notification.findMany({ where: { organizationId: id, type: "webhookDisabled" } });
    expect(notified.map(({ userId }) => userId)).toEqual([user.id]);
    expect(notified.map(({ userId }) => userId)).not.toContain(member.id);
  });

  it("turns the endpoint off at once when the receiver says 410 Gone", async () => {
    const { id, actor } = await workspace();
    const { id: endpointId, hook } = await endpoint(id, { events: ["invoice.issued"] });
    await issue(actor);
    await forceStubStatus(hook, 410);
    expect(await dispatchWebhooks(db, { now: new Date(Date.now() + 1_000) })).toMatchObject({ failed: 1, disabled: 1 });
    expect(await db.webhookEndpoint.findUnique({ where: { id: endpointId } })).toMatchObject({ enabled: false, disabledReason: "gone" });
  });

  it("does not follow a name to this server's own network", async () => {
    const { id, actor } = await workspace();
    const { id: endpointId } = await endpoint(id, { events: ["invoice.issued"] });
    // Written past the check on save, as if DNS had changed since.
    await db.webhookEndpoint.update({ where: { id: endpointId }, data: { url: "https://localtest.internal/hook" } });
    await issue(actor);
    await dispatchWebhooks(db, { now: new Date(Date.now() + 1_000) });
    expect(await db.webhookDelivery.findFirst({ where: { endpointId } })).toMatchObject({ status: "PENDING", lastStatus: null, lastError: "The URL must point to a public host" });
  });
});

describe("HOOK-INT-03 managing endpoints", () => {
  it("signs with both secrets for a day after a rotation", async () => {
    const { id } = await workspace();
    const created = await endpoint(id);
    const send = async (now: Date) => {
      await resetStub();
      expect((await test(request(path(id, `/${created.id}/test`), { method: "POST" }), routeParams({ id, endpointId: created.id }))).status).toBe(202);
      await dispatchWebhooks(db, { now });
      return (await received(created.hook))[0];
    };
    const { data } = await (await rotate(request(path(id, `/${created.id}/secret`), { method: "POST" }), routeParams({ id, endpointId: created.id }))).json();
    expect(data.secret).not.toBe(created.secret);
    const during = await send(new Date(Date.now() + 1_000));
    expect(verify(data.secret, during).type).toBe("webhook.test");
    expect(verify(created.secret, during).type).toBe("webhook.test");

    const after = await send(new Date(Date.now() + 25 * HOUR));
    expect(String(after.headers["webhook-signature"]).split(" ")).toHaveLength(1);
  });

  it("shows the secret once and stores it encrypted", async () => {
    const { id } = await workspace();
    const { secret, id: endpointId } = await endpoint(id);
    const { data } = await (await list(request(path(id)), routeParams({ id }))).json();
    expect(data).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain("whsec_");
    expect(JSON.stringify(data)).not.toContain("Ciphertext");
    expect((await db.webhookEndpoint.findUniqueOrThrow({ where: { id: endpointId } })).secretCiphertext).not.toContain(secret);
  });

  it("refuses addresses inside a network and unknown events", async () => {
    const { id } = await workspace();
    const attempt = async (body: object) => (await POST(request(path(id), { method: "POST", body }), routeParams({ id }))).status;
    for (const url of ["http://example.com/x", "https://10.0.0.1/x", "https://169.254.169.254/latest", "https://localhost/x", "https://user:pass@example.com/", "nonsense"]) {
      expect(await attempt({ url, events: ["invoice.paid"] })).toBe(400);
    }
    expect(await attempt({ url: "https://example.com/x", events: ["invoice.exploded"] })).toBe(400);
    expect(await attempt({ url: "https://example.com/x", events: [] })).toBe(400);
  });

  it("is off without an encryption key", async () => {
    const { id } = await workspace();
    vi.stubEnv("WORKSPACE_NOTIFICATION_ENCRYPTION_KEY", "");
    const response = await POST(request(path(id), { method: "POST", body: { url: "https://example.com/x", events: ["invoice.paid"] } }), routeParams({ id }));
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("ENCRYPTION_NOT_CONFIGURED");
  });

  it("sends a finished delivery again on request", async () => {
    const { id, actor } = await workspace();
    const { id: endpointId, hook } = await endpoint(id, { events: ["invoice.issued"] });
    await issue(actor);
    await dispatchWebhooks(db, { now: new Date(Date.now() + 1_000) });
    const { data } = await (await deliveries(request(path(id, `/${endpointId}/deliveries`)), routeParams({ id, endpointId }))).json();
    expect(data).toMatchObject([{ status: "SUCCEEDED", attempts: 1, lastStatus: 200 }]);
    expect((await retry(request(path(id, "/x"), { method: "POST" }), routeParams({ id, endpointId, deliveryId: data[0].id }))).status).toBe(204);
    await dispatchWebhooks(db, { now: new Date(Date.now() + 1_000) });
    expect(await received(hook)).toHaveLength(2);
  });

  it("belongs to owners and admins of the workspace", async () => {
    const { id } = await workspace();
    const { id: endpointId, hook } = await endpoint(id);
    const body = { url: `${stubUrl()}${hook}`, events: ["invoice.paid"], enabled: false };
    const everything = (organizationId: string) => [
      () => list(request(path(organizationId)), routeParams({ id: organizationId })),
      () => POST(request(path(organizationId), { method: "POST", body }), routeParams({ id: organizationId })),
      () => PUT(request(path(organizationId, `/${endpointId}`), { method: "PUT", body }), routeParams({ id: organizationId, endpointId })),
      () => rotate(request(path(organizationId, "/x"), { method: "POST" }), routeParams({ id: organizationId, endpointId })),
      () => test(request(path(organizationId, "/x"), { method: "POST" }), routeParams({ id: organizationId, endpointId })),
      () => deliveries(request(path(organizationId, "/x")), routeParams({ id: organizationId, endpointId })),
      () => DELETE(request(path(organizationId, "/x"), { method: "DELETE" }), routeParams({ id: organizationId, endpointId })),
    ];
    signInAs(await createMember(id, "MEMBER"));
    for (const attempt of everything(id)) expect((await attempt()).status).toBe(403);
    const other = await workspace();
    for (const attempt of everything(id)) expect((await attempt()).status).toBe(404);
    // Someone else's endpoint under one's own workspace.
    for (const attempt of everything(other.id).slice(2)) expect((await attempt()).status).toBe(404);
    signOut();
    for (const attempt of everything(id)) expect((await attempt()).status).toBe(401);
    expect(await db.webhookEndpoint.findUnique({ where: { id: endpointId } })).toMatchObject({ enabled: true });
  });

  it("runs from the cron job only with its secret", async () => {
    expect((await cron(request("/api/cron/webhooks"))).status).toBe(401);
    expect((await cron(request("/api/cron/webhooks", { headers: { authorization: `Bearer ${E2E_SECRETS.CRON_SECRET}` } }))).status).toBe(200);
  });
});
