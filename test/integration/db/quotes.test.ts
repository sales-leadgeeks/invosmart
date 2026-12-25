// QUO-INT-*: quotes, the client's answer through the signed link, and the one
// invoice a quote becomes.
// @covers: /api/quotes, /api/quotes/[id], /api/quotes/[id]/status, /api/quotes/[id]/decision, /api/quotes/[id]/convert, /api/quotes/[id]/send-email, /api/quotes/[id]/pdf, /api/share/quote-decision, /api/share/quotes/[id]/pdf (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as list, POST } from "@/app/api/quotes/route";
import { DELETE, GET, PUT } from "@/app/api/quotes/[id]/route";
import { POST as convert } from "@/app/api/quotes/[id]/convert/route";
import { POST as record } from "@/app/api/quotes/[id]/decision/route";
import { GET as pdf } from "@/app/api/quotes/[id]/pdf/route";
import { POST as sendEmail } from "@/app/api/quotes/[id]/send-email/route";
import { PATCH as setStatus } from "@/app/api/quotes/[id]/status/route";
import { POST as answer } from "@/app/api/share/quote-decision/route";
import { GET as sharedPdf } from "@/app/api/share/quotes/[id]/pdf/route";
import { addDays, toCalendarDate } from "@/lib/dates";
import { quoteLink } from "@/lib/quotes/share";
import { clearRateLimiters } from "@/lib/rate-limit";
import { createLinkToken } from "@/lib/signed-links";

import { createMember, createUserWithWorkspace, db, forceStubStatus, request, resetStub, routeParams, signInAs, signOut, stubRequests } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const path = "/api/quotes";
const today = () => toCalendarDate(new Date(), "Asia/Jakarta");
const content = () => ({
  client: "Acme",
  currency: "USD",
  items: [{ name: "Design", qty: 3, price: 12_050 }],
  taxes: [{ name: "VAT", rateBps: 1_000 }],
  discount: { type: "PERCENT", value: 1_000 },
  notes: "Half up front",
  issuedOn: today(),
  validUntil: addDays(today(), 14),
});
const post = (body: unknown) => POST(request(path, { method: "POST", body }), routeParams({}));
const put = (id: string, body: unknown) => PUT(request(`${path}/${id}`, { method: "PUT", body }), routeParams({ id }));
const act = (handler: typeof convert, id: string, action: string, body?: unknown, method = "POST") =>
  handler(request(`${path}/${id}/${action}`, { method, body }), routeParams({ id }));
const tokenOf = (id: string) => new URL(quoteLink(id)).searchParams.get("token")!;
const reply = (id: string, body: Record<string, unknown> = {}) =>
  answer(
    request("/api/share/quote-decision", { method: "POST", body: { quoteId: id, token: tokenOf(id), revision: 1, decision: "ACCEPTED", name: "Budi", ...body } }),
    routeParams({}),
  );
const read = (id: string) => db.quote.findUniqueOrThrow({ where: { id } });

const create = async (overrides: Record<string, unknown> = {}) => {
  const response = await post({ ...content(), ...overrides });
  expect(response.status).toBe(201);
  return (await response.json()).data as { id: string; number: string; total: number };
};
const sent = async (overrides: Record<string, unknown> = {}) => {
  const quote = await create(overrides);
  expect((await act(setStatus, quote.id, "status", { status: "SENT" }, "PATCH")).status).toBe(200);
  return quote;
};
const workspace = async () => {
  const context = await createUserWithWorkspace();
  signInAs(context.user);
  return context;
};

beforeEach(async () => {
  clearRateLimiters();
  await resetStub();
});
afterEach(() => vi.unstubAllEnvs());

describe("QUO-INT-01 writing quotes", () => {
  it("numbers and prices a draft on the server", async () => {
    await workspace();
    // 361.50 - 10% = 325.35, plus 10% tax rounded half up = 32.54
    const first = await create();
    expect(first).toMatchObject({ number: expect.stringMatching(/^QUO-\d{6}-001$/), total: 35_789, status: "DRAFT", revision: 1 });
    expect((await create()).number).toMatch(/-002$/);
  });

  it("refuses an expiry before the date, and a client of another workspace", async () => {
    const other = await createUserWithWorkspace();
    const foreign = await db.client.create({ data: { name: "Foreign", userId: other.user.id, organizationId: other.organization.id } });
    await workspace();
    expect((await post({ ...content(), validUntil: addDays(today(), -1) })).status).toBe(400);
    expect((await post({ ...content(), clientId: foreign.id })).status).toBe(404);
  });

  it("counts a change to a sent quote as a new revision, and reopens a declined one as a draft", async () => {
    await workspace();
    const quote = await sent();
    expect((await put(quote.id, { ...content(), notes: "Changed" })).status).toBe(200);
    expect(await read(quote.id)).toMatchObject({ status: "SENT", revision: 2 });

    expect((await reply(quote.id, { revision: 2, decision: "DECLINED", reason: "Too expensive" })).status).toBe(200);
    expect(await read(quote.id)).toMatchObject({ status: "DECLINED", decidedBy: "Budi", declineReason: "Too expensive" });
    await put(quote.id, { ...content(), items: [{ name: "Design", qty: 1, price: 10_000 }] });
    expect(await read(quote.id)).toMatchObject({ status: "DRAFT", revision: 3, decidedBy: null, declineReason: null });
  });

  it("lists by state, with expired quotes apart from open ones", async () => {
    await workspace();
    const open = await sent();
    const expired = await sent({ issuedOn: "2026-01-01", validUntil: "2026-01-31" });
    await create({ client: "Beta" });
    const ask = async (query: string) => (await list(request(`${path}?${query}`), routeParams({}))).json();
    expect((await ask("")).counts).toMatchObject({ ALL: 3, DRAFT: 1, SENT: 1, EXPIRED: 1, ACCEPTED: 0 });
    expect((await ask("status=expired")).data.map(({ id }: { id: string }) => id)).toEqual([expired.id]);
    expect((await ask("status=sent")).data.map(({ id }: { id: string }) => id)).toEqual([open.id]);
    expect((await ask("q=beta")).pagination.total).toBe(1);
  });
});

describe("QUO-INT-02 the client's answer", () => {
  it("accepts without a session, and repeating the answer changes nothing", async () => {
    await workspace();
    const quote = await sent();
    signOut();
    expect((await reply(quote.id)).status).toBe(200);
    const accepted = await read(quote.id);
    expect(accepted).toMatchObject({ status: "ACCEPTED", decidedBy: "Budi" });

    expect((await reply(quote.id, { name: "Someone else" })).status).toBe(200);
    expect(await read(quote.id)).toMatchObject({ decidedBy: "Budi", decidedAt: accepted.decidedAt });
    expect((await reply(quote.id, { decision: "DECLINED" })).status).toBe(409);
  });

  it("records one of two opposite answers that arrive together", async () => {
    await workspace();
    const quote = await sent();
    const responses = await Promise.all([reply(quote.id), reply(quote.id, { decision: "DECLINED" })]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const winner = responses.find(({ status }) => status === 200)!;
    expect((await winner.json()).data.status).toBe((await read(quote.id)).status);
  });

  it("refuses an answer to a version the client has not seen", async () => {
    await workspace();
    const quote = await sent();
    await put(quote.id, { ...content(), items: [{ name: "Design", qty: 3, price: 99_999 }] });
    const stale = await reply(quote.id);
    expect(stale.status).toBe(409);
    expect((await stale.json()).code).toBe("QUOTE_CHANGED");
    expect((await read(quote.id)).status).toBe("SENT");
  });

  it("refuses expired quotes, drafts, and every token that was not made for the quote", async () => {
    await workspace();
    const expired = await sent({ issuedOn: "2026-01-01", validUntil: "2026-01-31" });
    expect((await (await reply(expired.id)).json()).code).toBe("QUOTE_EXPIRED");
    expect((await reply((await create()).id)).status).toBe(404);

    const quote = await sent();
    const old = createLinkToken({ kind: "quote", id: quote.id }, 1, new Date("2026-01-01"));
    const forged = `${tokenOf(quote.id).split(".")[0]}.${tokenOf(expired.id).split(".")[1]}`;
    for (const token of [tokenOf(expired.id), createLinkToken({ kind: "portal", id: quote.id }, 1), old, forged, "x"]) {
      expect((await reply(quote.id, { token })).status).toBe(404);
      const file = await sharedPdf(request(`/api/share/quotes/${quote.id}/pdf?token=${encodeURIComponent(token)}`), routeParams({ id: quote.id }));
      expect(file.status).toBe(404);
    }
    expect((await reply(quote.id, { name: " " })).status).toBe(400);
    expect((await read(quote.id)).status).toBe("SENT");
  });

  it("serves the PDF to whoever has the link", async () => {
    await workspace();
    const quote = await sent();
    signOut();
    const file = await sharedPdf(request(`/api/share/quotes/${quote.id}/pdf?token=${encodeURIComponent(tokenOf(quote.id))}`), routeParams({ id: quote.id }));
    expect(file.status).toBe(200);
    expect(file.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await file.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("QUO-INT-03 becoming an invoice", () => {
  it("makes one draft invoice with the same content, however often it is asked", async () => {
    const { user, organization } = await workspace();
    const client = await db.client.create({ data: { name: "Acme", userId: user.id, organizationId: organization.id } });
    const quote = await sent({ clientId: client.id });
    expect((await act(convert, quote.id, "convert")).status).toBe(409);
    await act(record, quote.id, "decision", { decision: "ACCEPTED" });

    const responses = await Promise.all([1, 2, 3].map(() => act(convert, quote.id, "convert")));
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 200, 201]);
    const invoices = await db.invoice.findMany({ where: { quoteId: quote.id } });
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({
      organizationId: organization.id,
      clientId: client.id,
      status: "DRAFT",
      currency: "USD",
      total: quote.total,
      discount: 3_615,
      notes: "Half up front",
      dueAt: expect.any(Date),
    });
  });

  it("keeps an accepted quote as it was agreed", async () => {
    await workspace();
    const quote = await sent();
    await reply(quote.id);
    expect((await put(quote.id, content())).status).toBe(409);
    expect((await act(DELETE as typeof convert, quote.id, "", undefined, "DELETE")).status).toBe(409);
    expect((await act(sendEmail, quote.id, "send-email", { to: "a@b.invosmart.test" })).status).toBe(409);
  });
});

describe("QUO-INT-04 sending", () => {
  const emails = async () => (await stubRequests()).filter(({ method, path: url }) => method === "POST" && url.startsWith("/resend/emails"));
  const withClient = async () => {
    const { user, organization } = await workspace();
    const client = await db.client.create({ data: { name: "Acme", email: "ap@acme.invosmart.test", userId: user.id, organizationId: organization.id } });
    return create({ clientId: client.id });
  };

  it("emails the link to the client and marks the quote as sent", async () => {
    const quote = await withClient();
    expect((await act(sendEmail, quote.id, "send-email")).status).toBe(200);
    const [email] = await emails();
    expect(email.json).toMatchObject({ to: "ap@acme.invosmart.test", subject: expect.stringContaining(quote.number) });
    expect(String(email.json?.text)).toContain(`/share/quotes/${quote.id}?token=`);
    expect(await read(quote.id)).toMatchObject({ status: "SENT", sentTo: "ap@acme.invosmart.test", sentAt: expect.any(Date) });
  });

  it("leaves the draft alone when the email did not go out", async () => {
    const quote = await withClient();
    await forceStubStatus("/resend/emails", 503);
    expect((await act(sendEmail, quote.id, "send-email")).status).toBe(503);
    vi.stubEnv("RESEND_API_KEY", "");
    const off = await act(sendEmail, quote.id, "send-email");
    expect(off.status).toBe(503);
    expect((await off.json()).code).toBe("EMAIL_NOT_CONFIGURED");
    expect((await read(quote.id)).status).toBe("DRAFT");
  });
});

describe("QUO-INT-05 access", () => {
  const everyWrite = (id: string) => [
    () => put(id, content()),
    () => act(setStatus, id, "status", { status: "SENT" }, "PATCH"),
    () => act(record, id, "decision", { decision: "ACCEPTED" }),
    () => act(convert, id, "convert"),
    () => act(sendEmail, id, "send-email", { to: "a@b.invosmart.test" }),
    () => act(DELETE as typeof convert, id, "", undefined, "DELETE"),
  ];
  const everyRead = (id: string) => [
    () => GET(request(`${path}/${id}`), routeParams({ id })),
    () => act(pdf, id, "pdf", undefined, "GET"),
  ];

  it("answers 404 for a quote of another workspace and leaves it unchanged", async () => {
    await workspace();
    const quote = await sent();
    const before = await read(quote.id);
    await workspace();
    for (const attempt of [...everyWrite(quote.id), ...everyRead(quote.id)]) expect((await attempt()).status).toBe(404);
    expect({ ...(await read(quote.id)) }.updatedAt).toEqual(before.updatedAt);
    expect((await (await list(request(path), routeParams({}))).json()).data).toEqual([]);
  });

  it("lets a viewer read only, and nobody in without a session", async () => {
    const { organization } = await workspace();
    const quote = await sent();
    signInAs(await createMember(organization.id, "VIEWER"));
    for (const attempt of everyRead(quote.id)) expect((await attempt()).status).toBe(200);
    for (const attempt of [() => post(content()), ...everyWrite(quote.id)]) expect((await attempt()).status).toBe(403);
    signOut();
    for (const attempt of [...everyRead(quote.id), ...everyWrite(quote.id)]) expect((await attempt()).status).toBe(401);
  });
});
