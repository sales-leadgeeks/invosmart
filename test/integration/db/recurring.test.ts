// REC-INT-*: schedules that create invoices, and the cron job behind them.
// @covers: /api/invoices/recurring, /api/invoices/recurring/[id], /api/invoices/recurring/[id]/status, /api/cron/recurring-invoices (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as cron } from "@/app/api/cron/recurring-invoices/route";
import { GET as list, POST } from "@/app/api/invoices/recurring/route";
import { DELETE, GET, PUT } from "@/app/api/invoices/recurring/[id]/route";
import { PATCH as setStatus } from "@/app/api/invoices/recurring/[id]/status/route";
import { addDays, toCalendarDate } from "@/lib/dates";
import { clearRateLimiters } from "@/lib/rate-limit";
import { runRecurringInvoices } from "@/lib/recurring/run";

import { createUser, createUserWithWorkspace, DAY_MS, db, forceStubStatus, request, resetStub, routeParams, signInAs, stubRequests } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const path = "/api/invoices/recurring";
const today = () => toCalendarDate(new Date(), "Asia/Jakarta");
const content = () => ({
  client: "Acme",
  currency: "USD",
  items: [{ name: "Retainer", qty: 1, price: 10_050 }],
  taxes: [],
  frequency: "monthly",
  startOn: today(),
  dueInDays: 14,
});
const post = (body: unknown) => POST(request(path, { method: "POST", body }), routeParams({}));
const put = (id: string, body: unknown) => PUT(request(`${path}/${id}`, { method: "PUT", body }), routeParams({ id }));
const status = (id: string, value: string) => setStatus(request(`${path}/${id}/status`, { method: "PATCH", body: { status: value } }), routeParams({ id }));
const create = async (overrides: Record<string, unknown> = {}) => {
  const response = await post({ ...content(), ...overrides });
  expect(response.status).toBe(201);
  return (await response.json()).data;
};
const invoicesOf = (recurringId: string) => db.invoice.findMany({ where: { recurringId }, orderBy: { recurringOn: "asc" } });
const read = (id: string) => db.recurringInvoice.findUniqueOrThrow({ where: { id } });
/** Midnight of a calendar date in Jakarta, plus an hour. */
const at = (date: string) => new Date(`${date}T01:00:00+07:00`);
const emails = async () => (await stubRequests()).filter(({ method, path: url }) => method === "POST" && url.startsWith("/resend/emails"));

const workspace = async () => {
  const context = await createUserWithWorkspace();
  signInAs(context.user);
  return context;
};
const withClient = async () => {
  const context = await workspace();
  const client = await db.client.create({
    data: { name: "Acme", email: "ap@acme.invosmart.test", userId: context.user.id, organizationId: context.organization.id },
  });
  return { ...context, client };
};

beforeEach(async () => {
  clearRateLimiters();
  await resetStub();
  // Schedules of earlier tests must not run in later ones.
  await db.recurringInvoice.updateMany({ data: { status: "PAUSED" } });
  await db.invoice.updateMany({ data: { sendPending: false } });
});
afterEach(() => vi.unstubAllEnvs());

describe("REC-INT-01 creating invoices", () => {
  it("creates the due invoice once, however often and however parallel the job runs", async () => {
    await workspace();
    const schedule = await create();
    expect(schedule).toMatchObject({ total: 10_050, nextOn: today(), status: "ACTIVE" });

    await Promise.all([runRecurringInvoices(db), runRecurringInvoices(db), runRecurringInvoices(db)]);
    await runRecurringInvoices(db);

    const invoices = await invoicesOf(schedule.id);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({ status: "DRAFT", currency: "USD", total: 10_050, recurringOn: today(), sendPending: false });
    expect(toCalendarDate(invoices[0].issuedAt, "Asia/Jakarta")).toBe(today());
    expect(toCalendarDate(invoices[0].dueAt!, "Asia/Jakarta")).toBe(addDays(today(), 14));
    expect(await read(schedule.id)).toMatchObject({ position: 1, status: "ACTIVE" });
  });

  it("starts on the day in the workspace's time zone, not in UTC", async () => {
    const { organization } = await workspace();
    await db.organization.update({ where: { id: organization.id }, data: { timeZone: "America/New_York" } });
    const schedule = await create({ startOn: "2030-06-15" });
    await runRecurringInvoices(db, new Date("2030-06-15T03:59:00Z"));
    expect(await invoicesOf(schedule.id)).toHaveLength(0);
    await runRecurringInvoices(db, new Date("2030-06-15T04:01:00Z"));
    expect(await invoicesOf(schedule.id)).toHaveLength(1);
  });

  it("catches up after downtime with one invoice per date, each with its own date and month number", async () => {
    await workspace();
    const schedule = await create({ startOn: "2030-01-31", endOn: "2030-04-30" });
    await runRecurringInvoices(db, at("2030-05-10"));
    const invoices = await invoicesOf(schedule.id);
    expect(invoices.map(({ recurringOn }) => recurringOn)).toEqual(["2030-01-31", "2030-02-28", "2030-03-31", "2030-04-30"]);
    expect(invoices.map(({ number }) => number)).toEqual(["INV-203001-001", "INV-203002-001", "INV-203003-001", "INV-203004-001"]);
    expect(await read(schedule.id)).toMatchObject({ status: "ENDED", nextOn: null });
  });

  it("does not make up for what passed during a pause", async () => {
    await workspace();
    const schedule = await create({ frequency: "weekly" });
    expect((await status(schedule.id, "PAUSED")).status).toBe(200);
    await runRecurringInvoices(db);
    expect(await invoicesOf(schedule.id)).toHaveLength(0);
    // As if it had been paused three weeks ago.
    const startOn = addDays(today(), -21);
    await db.recurringInvoice.update({ where: { id: schedule.id }, data: { startOn: addDays(startOn, 1), nextOn: addDays(startOn, 1) } });
    const { data } = await (await status(schedule.id, "ACTIVE")).json();
    expect(data).toMatchObject({ status: "ACTIVE", nextOn: addDays(today(), 1), position: 3 });
  });

  it("goes on with the other schedules when one is broken, and shows the problem", async () => {
    await workspace();
    const broken = await create();
    const fine = await create();
    await db.recurringInvoice.update({ where: { id: broken.id }, data: { items: [{ name: "x", qty: 1_000_000, price: 9_000_000_000_000 }] } });
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    expect(await runRecurringInvoices(db)).toMatchObject({ created: 1, failed: 1 });
    expect((await read(broken.id)).lastError).toContain("too large");
    expect(await invoicesOf(fine.id)).toHaveLength(1);
  });
});

describe("REC-INT-02 automatic sending", () => {
  it("emails the invoice once and issues it", async () => {
    const { client } = await withClient();
    const schedule = await create({ clientId: client.id, autoSend: true });
    expect(await runRecurringInvoices(db)).toMatchObject({ created: 1, sent: 1, sendFailed: 0 });
    await runRecurringInvoices(db);
    expect((await emails()).map(({ json }) => json?.to)).toEqual([client.email]);
    expect((await invoicesOf(schedule.id))[0]).toMatchObject({ status: "SENT", sendPending: false });
  });

  it("keeps a draft waiting when email fails for a while, and sends it later", async () => {
    const { client } = await withClient();
    const schedule = await create({ clientId: client.id, autoSend: true });
    await forceStubStatus("/resend/emails", 503);
    expect(await runRecurringInvoices(db)).toMatchObject({ created: 1, sent: 0, sendFailed: 1 });
    const [invoice] = await invoicesOf(schedule.id);
    expect(invoice).toMatchObject({ status: "DRAFT", sendPending: true });
    expect((await read(schedule.id)).lastError).toBeTruthy();

    // The wait before the next try is over.
    const [entry] = invoice.emailLog as Array<Record<string, unknown>>;
    await db.invoice.update({ where: { id: invoice.id }, data: { emailLog: [{ ...entry, nextRetryAt: new Date(Date.now() - DAY_MS).toISOString() }] as never } });
    expect(await runRecurringInvoices(db)).toMatchObject({ created: 0, sent: 1 });
    expect((await invoicesOf(schedule.id))[0]).toMatchObject({ status: "SENT", sendPending: false });
  });

  it("waits while email is not configured, and gives up on an address that is refused", async () => {
    const { client } = await withClient();
    const schedule = await create({ clientId: client.id, autoSend: true });
    vi.stubEnv("RESEND_API_KEY", "");
    await runRecurringInvoices(db);
    expect((await invoicesOf(schedule.id))[0].sendPending).toBe(true);
    vi.unstubAllEnvs();
    await forceStubStatus("/resend/emails", 422);
    await runRecurringInvoices(db);
    expect((await invoicesOf(schedule.id))[0]).toMatchObject({ status: "DRAFT", sendPending: false });
  });

  it("is only offered for a saved client with an email address", async () => {
    await workspace();
    const response = await post({ ...content(), autoSend: true });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "AUTO_SEND_NEEDS_EMAIL", field: "autoSend" });
  });
});

describe("REC-INT-03 editing", () => {
  it("changes later invoices only, and restarts the count when the dates change", async () => {
    await workspace();
    const schedule = await create();
    await runRecurringInvoices(db);
    const items = [{ name: "Retainer", qty: 1, price: 20_000 }];
    expect((await (await put(schedule.id, { ...content(), items })).json()).data).toMatchObject({ total: 20_000, position: 1 });
    expect((await invoicesOf(schedule.id))[0].total).toBe(10_050);

    const startOn = addDays(today(), 3);
    expect((await (await put(schedule.id, { ...content(), items, startOn })).json()).data).toMatchObject({ position: 0, nextOn: startOn });
    expect((await put(schedule.id, { ...content(), startOn: addDays(today(), -1) })).status).toBe(400);
  });

  it.each([
    ["an unknown frequency", { frequency: "hourly" }],
    ["an end before the start", { endOn: "2020-01-01" }],
    ["a start in the past", { startOn: "2020-01-01" }],
    ["no items", { items: [] }],
    ["a date that does not exist", { startOn: "2030-02-30" }],
  ])("rejects %s", async (_name, overrides) => {
    await workspace();
    expect((await post({ ...content(), ...overrides })).status).toBe(400);
  });

  it("keeps the invoices when the schedule is deleted", async () => {
    const { organization } = await workspace();
    const schedule = await create();
    await runRecurringInvoices(db);
    expect((await DELETE(request(`${path}/${schedule.id}`, { method: "DELETE" }), routeParams({ id: schedule.id }))).status).toBe(204);
    expect(await db.invoice.findMany({ where: { organizationId: organization.id } })).toEqual([expect.objectContaining({ recurringId: null, recurringOn: today() })]);
  });
});

describe("REC-INT-04 access", () => {
  it("is closed to other workspaces, viewers and visitors", async () => {
    const owner = await workspace();
    const { id } = await create();
    const reads = () => [GET(request(`${path}/${id}`), routeParams({ id }))];
    const writes = () => [put(id, content()), status(id, "PAUSED"), DELETE(request(`${path}/${id}`, { method: "DELETE" }), routeParams({ id }))];
    const statuses = async (calls: Promise<Response>[]) => (await Promise.all(calls)).map((response) => response.status);

    await workspace();
    expect(await statuses([...reads(), ...writes()])).toEqual([404, 404, 404, 404]);
    expect((await (await list(request(path), routeParams({}))).json()).data).toEqual([]);

    const viewer = await createUser();
    await db.membership.create({ data: { organizationId: owner.organization.id, userId: viewer.id, role: "VIEWER" } });
    await db.user.update({ where: { id: viewer.id }, data: { activeOrganizationId: owner.organization.id } });
    signInAs(viewer);
    expect(await statuses([...reads(), ...writes(), post(content())])).toEqual([200, 403, 403, 403, 403]);

    signInAs(null);
    expect(await statuses([...reads(), ...writes(), post(content())])).toEqual(Array(5).fill(401));
    expect((await read(id)).status).toBe("ACTIVE");
  });

  it("runs only with the cron secret", async () => {
    expect((await cron(request("/api/cron/recurring-invoices"))).status).toBe(401);
    const response = await cron(request("/api/cron/recurring-invoices", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, created: 0 });
  });
});
