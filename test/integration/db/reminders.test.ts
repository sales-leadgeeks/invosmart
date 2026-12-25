// REM-INT-*: reminders from the rule to the client, through provider stubs, and
// what the providers report afterwards.
// @covers: /api/cron/reminders, /api/cron/reminder-delivery, /api/reminders, /api/reminders/retry, /api/reminders/[deliveryId]/retry, /api/webhooks/resend, /api/webhooks/whatsapp (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as remindersCron } from "@/app/api/cron/reminders/route";
import { GET as deliveryCron } from "@/app/api/cron/reminder-delivery/route";
import { GET as list } from "@/app/api/reminders/route";
import { POST as retryAll } from "@/app/api/reminders/retry/route";
import { POST as retryOne } from "@/app/api/reminders/[deliveryId]/retry/route";
import { POST as resendWebhook } from "@/app/api/webhooks/resend/route";
import { GET as whatsappVerify, POST as whatsappWebhook } from "@/app/api/webhooks/whatsapp/route";
import { addDays, endOfDay, toCalendarDate } from "@/lib/dates";
import { recordPayment } from "@/lib/invoices/ledger";
import { loadTimeline } from "@/lib/invoices/timeline";
import { clearRateLimiters } from "@/lib/rate-limit";
import { claimDelivery, dispatchReminders, LEASE_MS, MAX_ATTEMPTS } from "@/lib/reminders/deliver";
import { reminderTime, scheduleReminders } from "@/lib/reminders/schedule";
import { E2E_SECRETS } from "../../e2e/playwright.env";
import { signResend } from "../../e2e/support/webhooks";

import { createInvoice, createMember, createUserWithWorkspace, db, forceStubStatus, request, resetStub, routeParams, signInAs, stubRequests, uid } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const ZONE = "Asia/Jakarta";
const MINUTE = 60_000;
const at = (date: string, time = "10:00") => new Date(`${date}T${time}:00+07:00`);
const DUE = "2026-06-18";
/** The day of a reminder three days before the due date. */
const DAY = "2026-06-15";

type Setup = { channels?: string[]; offsetDays?: number; email?: string | null; phone?: string | null; dueOn?: string; since?: Date };

/** A workspace with a rule and an invoice, both there since the start of the month. */
const setup = async ({ channels = ["EMAIL"], offsetDays = -3, email = `client+${uid()}@invosmart.test`, phone = null, dueOn = DUE, since = at("2026-06-01") }: Setup = {}) => {
  const { user, organization } = await createUserWithWorkspace();
  const owner = { userId: user.id, organizationId: organization.id };
  const client = await db.client.create({ data: { ...owner, name: "Acme", email, phone } });
  const rule = async (offset: number) => {
    const created = await db.invoiceReminderRule.create({ data: { organizationId: organization.id, name: "Rule", offsetDays: offset, channels } });
    await db.$executeRaw`UPDATE "InvoiceReminderRule" SET "updatedAt" = ${since} WHERE "id" = ${created.id}`;
    return created;
  };
  const invoice = await createInvoice({ ...owner, status: "SENT", total: 500_000, clientId: client.id, client: client.name, dueAt: endOfDay(dueOn, ZONE), issuedAt: since });
  await db.$executeRaw`UPDATE "Invoice" SET "createdAt" = ${since} WHERE "id" = ${invoice.id}`;
  const actor = { ...owner, source: "app" };
  return { user, organization, actor, client, invoice, addRule: rule, rule: await rule(offsetDays) };
};

const occurrences = (invoiceId: string) => db.invoiceReminderOccurrence.findMany({ where: { invoiceId }, orderBy: { scheduledAt: "asc" }, include: { deliveries: true } });
const onlyDelivery = async (invoiceId: string) => (await occurrences(invoiceId))[0].deliveries[0];
const emailsTo = async (email: string | null) => (await stubRequests()).filter((entry) => entry.path === "/resend/emails" && entry.json?.to === email);
const run = async (now: Date) => {
  await scheduleReminders(db, now);
  return dispatchReminders(db, { now });
};
const cron = (path: string) => request(path, { headers: { authorization: `Bearer ${E2E_SECRETS.CRON_SECRET}` } });

const resendEvent = async (event: object, id = `evt_${uid()}`) => {
  const payload = JSON.stringify(event);
  const response = await resendWebhook(new Request("http://localhost:3000/api/webhooks/resend", { method: "POST", body: payload, headers: signResend(payload, { id }) }));
  return { status: response.status, body: await response.json() };
};

beforeEach(async () => {
  clearRateLimiters();
  await resetStub();
  // Rules and rows of earlier tests must not take part in later runs.
  await db.invoiceReminderRule.deleteMany({});
});
afterEach(() => vi.unstubAllEnvs());

describe("REM-INT-01 when a reminder is due", () => {
  it("is at 09:00 in the workspace's time zone, whatever time of day the invoice is due", () => {
    expect(reminderTime(endOfDay(DUE, ZONE), -3, ZONE)).toEqual(at(DAY, "09:00"));
    expect(reminderTime(at(DUE, "00:30"), 0, ZONE)).toEqual(at(DUE, "09:00"));
    // 09:00 stays 09:00 across a clock change.
    expect(reminderTime(new Date("2026-03-06T12:00:00Z"), 3, "America/New_York").toISOString()).toBe("2026-03-09T13:00:00.000Z");
  });

  it("creates each occurrence once and sends it once, however often and however parallel the jobs run", async () => {
    const { invoice, client } = await setup();
    await run(at(DAY, "08:59"));
    expect(await occurrences(invoice.id)).toHaveLength(0);

    const now = at(DAY, "09:01");
    await Promise.all([scheduleReminders(db, now), scheduleReminders(db, now)]);
    await Promise.all([dispatchReminders(db, { now }), dispatchReminders(db, { now }), dispatchReminders(db, { now })]);
    await run(at(DAY, "09:10"));

    const [occurrence, ...rest] = await occurrences(invoice.id);
    expect(rest).toHaveLength(0);
    expect(occurrence).toMatchObject({ status: "SENT", deliveries: [{ channel: "EMAIL", status: "SENT", attempts: 1 }] });
    const [email, ...more] = await emailsTo(client.email);
    expect(more).toHaveLength(0);
    expect(email.headers["idempotency-key"]).toBe(`reminder-delivery:v1:${occurrence.occurrenceKey}:EMAIL`);
    expect((await loadTimeline(db, invoice)).map(({ type }) => type)).toContain("REMINDED");
  });

  it("catches up after an outage, with only the latest reminder per invoice", async () => {
    const { invoice, client, addRule } = await setup();
    await addRule(0);
    await addRule(1);
    // Nothing ran from the 15th to the 20th.
    await run(at("2026-06-20"));
    expect((await occurrences(invoice.id)).map(({ status, error }) => [status, error])).toEqual([
      ["SKIPPED", "superseded"],
      ["SKIPPED", "superseded"],
      ["SENT", null],
    ]);
    expect(await emailsTo(client.email)).toHaveLength(1);
  });

  it("does not make up for reminders from before the rule or the invoice existed, or older than a week", async () => {
    const lateRule = await setup({ since: at("2026-06-16") });
    const old = await setup({ dueOn: "2026-06-01", since: at("2026-05-01") });
    await run(at("2026-06-18"));
    expect(await occurrences(lateRule.invoice.id)).toHaveLength(0);
    expect(await occurrences(old.invoice.id)).toHaveLength(0);
  });

  it("marks invoices overdue from the cron job, with one notification each", async () => {
    const yesterday = addDays(toCalendarDate(new Date(), ZONE), -1);
    const { invoice, user, organization } = await setup({ dueOn: yesterday, offsetDays: 30 });
    for (let index = 0; index < 2; index += 1) expect((await remindersCron(cron("/api/cron/reminders"))).status).toBe(200);
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe("OVERDUE");
    expect(await db.notification.findMany({ where: { organizationId: organization.id } })).toMatchObject([
      { userId: user.id, type: "invoiceOverdue", href: `/app/invoices/${invoice.id}`, data: { client: "Acme", amount: 500_000 } },
    ]);
    expect((await remindersCron(request("/api/cron/reminders"))).status).toBe(401);
    expect((await deliveryCron(request("/api/cron/reminder-delivery"))).status).toBe(401);
    expect((await deliveryCron(cron("/api/cron/reminder-delivery"))).status).toBe(200);
  });
});

describe("REM-INT-02 sending", () => {
  it("retries a provider failure later on the same row, then gives up and tells the team", async () => {
    const { invoice, organization } = await setup();
    await forceStubStatus("/resend/emails", 503, MAX_ATTEMPTS);
    const now = at(DAY);
    await run(now);
    expect(await onlyDelivery(invoice.id)).toMatchObject({ status: "RETRY", attempts: 1, errorCode: "resend_http_503", nextAttemptAt: new Date(now.getTime() + 5 * MINUTE) });
    expect((await dispatchReminders(db, { now: new Date(now.getTime() + MINUTE) })).scanned).toBe(0);
    for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt += 1) await dispatchReminders(db, { now: new Date(now.getTime() + attempt * 7 * 60 * MINUTE) });
    expect(await onlyDelivery(invoice.id)).toMatchObject({ status: "FAILED", attempts: MAX_ATTEMPTS, nextAttemptAt: null });
    expect(await db.notification.findMany({ where: { organizationId: organization.id } })).toMatchObject([{ type: "reminderFailed", data: { number: invoice.number } }]);
  });

  it("does not remind about an invoice that was paid in the meantime", async () => {
    const { invoice, actor, client } = await setup();
    await scheduleReminders(db, at(DAY));
    await recordPayment(db, actor, invoice.id, { amount: 500_000, paidAt: at(DAY), method: "cash" }, at(DAY));
    await dispatchReminders(db, { now: at(DAY) });
    expect(await onlyDelivery(invoice.id)).toMatchObject({ status: "SKIPPED", errorCode: "paid_invoice" });
    expect(await emailsTo(client.email)).toHaveLength(0);
  });

  it("gives a delivery to one worker, and back when that worker dies", async () => {
    const { invoice, client } = await setup();
    const now = at(DAY);
    await scheduleReminders(db, now);
    const [occurrence] = await occurrences(invoice.id);
    const { id } = await db.invoiceReminderDelivery.create({ data: { occurrenceId: occurrence.id, channel: "EMAIL" } });
    const claims = await Promise.all([claimDelivery(db, id, now), claimDelivery(db, id, now)]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    await dispatchReminders(db, { now: new Date(now.getTime() + MINUTE) });
    expect(await emailsTo(client.email)).toHaveLength(0);
    await dispatchReminders(db, { now: new Date(now.getTime() + LEASE_MS + MINUTE) });
    expect(await emailsTo(client.email)).toHaveLength(1);
    expect(await onlyDelivery(invoice.id)).toMatchObject({ status: "SENT", attempts: 2 });
  });

  it("takes turns between workspaces, and keeps going until nothing is due", async () => {
    const [busy, quiet] = [await setup(), await setup()];
    await busy.addRule(-2);
    await busy.addRule(-1);
    const now = at("2026-06-17");
    for (const day of ["2026-06-15", "2026-06-16", "2026-06-17"]) await scheduleReminders(db, at(day));
    expect(await dispatchReminders(db, { now, limit: 2 })).toMatchObject({ scanned: 2 });
    expect((await onlyDelivery(quiet.invoice.id)).status).toBe("SENT");
    expect((await dispatchReminders(db, { now, limit: 1, budgetMs: 10_000 })).scanned).toBeGreaterThan(1);
    expect((await occurrences(busy.invoice.id)).every(({ status }) => status !== "PENDING")).toBe(true);
  });

  it("asks for what is still open after a partial payment", async () => {
    const { actor, invoice, client } = await setup({ channels: ["EMAIL", "WHATSAPP"], phone: "0812-3456-7890" });
    await recordPayment(db, actor, invoice.id, { amount: 200_000, paidAt: at("2026-06-02"), method: "cash" }, at("2026-06-02"));
    await run(at(DAY));
    const [email] = await emailsTo(client.email);
    expect(String(email.json?.text)).toContain("300.000");
    const [message] = (await stubRequests()).filter((entry) => entry.path.startsWith("/whatsapp/"));
    expect(message.path).toBe("/whatsapp/v26.0/100000000000001/messages");
    expect(message.headers.authorization).toBe(`Bearer ${E2E_SECRETS.WHATSAPP_ACCESS_TOKEN}`);
    expect(message.json).toMatchObject({ to: "6281234567890", type: "template", template: { name: "invoice_reminder", language: { code: "en" } } });
    const parameters = (message.json as { template: { components: Array<{ parameters: Array<{ text: string }> }> } }).template.components[0].parameters.map(({ text }) => text);
    expect(parameters.slice(0, 2)).toEqual(["Acme", invoice.number]);
    expect(parameters[3]).toContain("300.000");
    expect(parameters[5]).toContain(`/share/${invoice.id}?token=`);
  });

  it("skips channels that are off or cannot reach the client, and says why", async () => {
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "");
    const { invoice } = await setup({ channels: ["EMAIL", "WHATSAPP", "SLACK"], email: null, phone: "0812-3456-7890" });
    await run(at(DAY));
    const [occurrence] = await occurrences(invoice.id);
    expect(occurrence.status).toBe("SKIPPED");
    expect(Object.fromEntries(occurrence.deliveries.map(({ channel, errorCode }) => [channel, errorCode]))).toEqual({
      EMAIL: "missing_recipient",
      WHATSAPP: "whatsapp_not_configured",
      SLACK: "slack_not_configured",
    });
  });
});

describe("REM-INT-03 what the provider reports later", () => {
  const sent = async (options: Setup = {}) => {
    const context = await setup(options);
    await run(at(DAY));
    const delivery = await onlyDelivery(context.invoice.id);
    expect(delivery.status).toBe("SENT");
    return { ...context, delivery, messageId: delivery.providerRef! };
  };
  const event = (type: string, messageId: string, to: string | null, invoiceId: string, extra: object = {}) => ({
    type,
    created_at: new Date().toISOString(),
    data: { email_id: messageId, to: [to], tags: { invoice_id: invoiceId }, ...extra },
  });

  it("a bounce makes the reminder FAILED, stops automatic email to the address, and notifies once", async () => {
    const { client, invoice, messageId, organization } = await sent();
    const bounce = event("email.bounced", messageId, client.email, invoice.id, { bounce: { type: "Permanent", message: "No such user" } });
    expect((await resendEvent(bounce, "evt_bounce")).body).toMatchObject({ matched: true });
    await resendEvent(bounce, "evt_bounce");
    expect(await onlyDelivery(invoice.id)).toMatchObject({ status: "FAILED", errorCode: "email_bounced", errorMessage: "No such user" });
    expect((await db.client.findUniqueOrThrow({ where: { id: client.id } })).emailProblem).toBe("bounced");
    const types = (await db.notification.findMany({ where: { organizationId: organization.id } })).map(({ type }) => type);
    expect(types.sort()).toEqual(["emailBounced", "reminderFailed"]);

    const second = await createInvoice({ userId: client.userId, organizationId: organization.id, clientId: client.id, status: "SENT", dueAt: endOfDay(DUE, ZONE), issuedAt: at("2026-06-01") });
    await run(at(DAY, "11:00"));
    expect(await onlyDelivery(second.id)).toMatchObject({ status: "SKIPPED", errorCode: "recipient_bounced" });
  });

  it("a delivery confirms the reminder and clears an earlier bounce, but not a complaint", async () => {
    const { client, invoice, messageId } = await sent();
    const problem = async () => (await db.client.findUniqueOrThrow({ where: { id: client.id } })).emailProblem;
    await db.client.update({ where: { id: client.id }, data: { emailProblem: "bounced" } });
    await resendEvent(event("email.delivered", messageId, client.email, invoice.id));
    expect(await onlyDelivery(invoice.id)).toMatchObject({ status: "SENT", deliveredAt: expect.any(Date) });
    expect(await problem()).toBeNull();
    await resendEvent(event("email.complained", messageId, client.email, invoice.id));
    expect(await problem()).toBe("complained");
    await resendEvent(event("email.delivered", messageId, client.email, invoice.id));
    expect(await problem()).toBe("complained");
  });

  it("ignores a temporary bounce, an address the client no longer has, and messages of unknown origin", async () => {
    const { client, invoice, messageId } = await sent();
    await resendEvent(event("email.bounced", messageId, client.email, invoice.id, { bounce: { type: "Transient" } }));
    await resendEvent(event("email.bounced", messageId, "old@invosmart.test", invoice.id, { bounce: { type: "Permanent" } }));
    expect((await db.client.findUniqueOrThrow({ where: { id: client.id } })).emailProblem).toBeNull();
    // The recipient alone does not identify a message: another workspace can have the same client.
    const { type, data } = event("email.bounced", "email_of_someone_else", client.email, invoice.id);
    expect((await resendEvent({ type, data: { ...data, tags: {} } })).body).toMatchObject({ matched: false });
  });

  it("finds old invoice emails without tags by their message id", async () => {
    const { invoice } = await setup();
    const messageId = `email_${uid()}`;
    await db.invoice.update({ where: { id: invoice.id }, data: { emailLog: [{ to: "a@invosmart.test", status: "accepted", attempt: 1, messageId }] } });
    expect((await resendEvent({ type: "email.delivered", data: { email_id: messageId, to: ["a@invosmart.test"] } })).body).toMatchObject({ matched: true });
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).emailLog).toMatchObject([{ status: "delivered" }]);
  });

  it("rejects unsigned events", async () => {
    const response = await resendWebhook(new Request("http://localhost:3000/api/webhooks/resend", { method: "POST", body: "{}" }));
    expect(response.status).toBe(400);
  });

  it("reads WhatsApp statuses with Meta's signature only", async () => {
    const { invoice, messageId } = await sent({ channels: ["WHATSAPP"], phone: "+62 812 3456 7890" });
    const body = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{ id: messageId, status: "failed", errors: [{ code: 131026, title: "Message undeliverable" }] }] } }] }] });
    const post = (signature?: string) => whatsappWebhook(request("/api/webhooks/whatsapp", { method: "POST", body, headers: signature ? { "x-hub-signature-256": signature } : {} }));
    const signature = (secret: string) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
    expect((await post()).status).toBe(401);
    expect((await post(signature("wrong"))).status).toBe(401);
    expect((await onlyDelivery(invoice.id)).status).toBe("SENT");
    expect((await post(signature(E2E_SECRETS.WHATSAPP_APP_SECRET))).status).toBe(200);
    expect(await onlyDelivery(invoice.id)).toMatchObject({ status: "FAILED", errorCode: "whatsapp_131026" });

    const verify = (token: string) => whatsappVerify(request(`/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=4711`));
    expect(await verify(E2E_SECRETS.WHATSAPP_VERIFY_TOKEN).text()).toBe("4711");
    expect(verify("wrong").status).toBe(403);
    vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "");
    expect(verify("").status).toBe(403);
  });
});

describe("REM-INT-04 the overview", () => {
  const failed = async () => {
    const context = await setup();
    await forceStubStatus("/resend/emails", 422);
    await run(at(DAY));
    const delivery = await onlyDelivery(context.invoice.id);
    expect(delivery.status).toBe("FAILED");
    signInAs(context.user);
    return { ...context, delivery };
  };
  const retry = (id: string) => retryOne(request(`/api/reminders/${id}/retry`, { method: "POST" }), routeParams({ deliveryId: id }));

  it("lists failures and sends them again with a new idempotency key", async () => {
    const { client, delivery } = await failed();
    const body = await (await list(request("/api/reminders?status=failed"), routeParams({}))).json();
    expect(body.counts).toMatchObject({ all: 1, failed: 1, sent: 0 });
    expect(body.data).toMatchObject([{ id: delivery.id, errorCode: "resend_http_422" }]);

    expect(await (await retry(delivery.id)).json()).toEqual({ data: { queued: 1 } });
    await dispatchReminders(db, { now: new Date(Date.now() + MINUTE) });
    expect(await db.invoiceReminderDelivery.findUnique({ where: { id: delivery.id } })).toMatchObject({ status: "SENT", attempts: 1, redrives: 1 });
    const keys = (await emailsTo(client.email)).map(({ headers }) => headers["idempotency-key"]);
    expect(new Set(keys).size).toBe(2);
    expect((await retry(delivery.id)).status).toBe(409);
  });

  it("retries all failures of open invoices in the workspace, and only there", async () => {
    const mine = await failed();
    const other = await failed();
    signInAs(mine.user);
    expect((await retry(other.delivery.id)).status).toBe(404);
    expect(await (await retryAll(request("/api/reminders/retry", { method: "POST" }), routeParams({}))).json()).toEqual({ data: { queued: 1 } });
    expect((await db.invoiceReminderDelivery.findUniqueOrThrow({ where: { id: other.delivery.id } })).status).toBe("FAILED");
    signInAs(await createMember(mine.organization.id, "VIEWER"));
    expect((await retry(mine.delivery.id)).status).toBe(403);
    expect((await list(request("/api/reminders"), routeParams({}))).status).toBe(200);
  });
});
