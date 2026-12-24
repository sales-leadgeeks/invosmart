// SEND-INT-*: emailing an invoice through the provider stub.
// @covers: /api/invoices/[id]/send-email (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/invoices/[id]/send-email/route";
import { loadTimeline } from "@/lib/invoices/timeline";
import { clearRateLimiters } from "@/lib/rate-limit";

import { createInvoice, createUser, createUserWithWorkspace, db, forceStubStatus, request, resetStub, routeParams, signInAs, stubRequests } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const send = (id: string, body?: unknown) => POST(request(`/api/invoices/${id}/send-email`, { method: "POST", body }), routeParams({ id }));
const emails = async () => (await stubRequests()).filter(({ method, path }) => method === "POST" && path.startsWith("/resend/emails"));
const to = "ap@client.invosmart.test";

const draft = async () => {
  const context = await createUserWithWorkspace();
  signInAs(context.user);
  const { user, organization } = context;
  const client = await db.client.create({ data: { name: "Acme", email: to, userId: user.id, organizationId: organization.id } });
  return { ...context, invoice: await createInvoice({ userId: user.id, organizationId: organization.id, clientId: client.id, status: "DRAFT" }) };
};

beforeEach(async () => {
  clearRateLimiters();
  await resetStub();
});
afterEach(() => vi.unstubAllEnvs());

describe("SEND-INT-01 emailing an invoice", () => {
  it("sends to the client, issues the draft and records both in the history", async () => {
    const { invoice, organization } = await draft();
    const response = await send(invoice.id);

    expect(response.status).toBe(200);
    const [email] = await emails();
    expect(email.json).toMatchObject({ to, subject: expect.stringContaining(invoice.number) });
    expect(String(email.json?.html)).toContain(`/share/${invoice.id}?token=`);
    expect(String(email.json?.text)).toContain(organization.name);
    expect(email.headers["idempotency-key"]).toContain(invoice.id);

    const stored = await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored).toMatchObject({ status: "SENT", emailedAt: expect.any(Date), emailLog: [expect.objectContaining({ to, status: "accepted", attempt: 1 })] });
    expect((await loadTimeline(db, stored)).map(({ type }) => type)).toEqual(["EMAILED", "ISSUED", "CREATED"]);
  });

  it("leaves a draft a draft when the provider is down, and asks to wait before the next try", async () => {
    const { invoice } = await draft();
    await forceStubStatus("/resend/emails", 503);

    const failed = await send(invoice.id);
    expect(failed.status).toBe(503);
    expect(Number(failed.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await failed.json()).toMatchObject({ code: "EMAIL_UNAVAILABLE", attempt: 1, retryable: true });
    expect((await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe("DRAFT");

    expect((await send(invoice.id)).status).toBe(503);
    expect(await emails()).toHaveLength(1);
  });

  it("stops after a permanent refusal", async () => {
    const { invoice } = await draft();
    await forceStubStatus("/resend/emails", 422);
    expect((await send(invoice.id)).status).toBe(502);
    const again = await send(invoice.id);
    expect(again.status).toBe(409);
    expect((await again.json()).code).toBe("EMAIL_FAILED_PERMANENTLY");
  });

  it("says when email is not configured, without pretending to send", async () => {
    const { invoice } = await draft();
    vi.stubEnv("RESEND_API_KEY", " ");
    const response = await send(invoice.id);
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("EMAIL_NOT_CONFIGURED");
    expect(await emails()).toEqual([]);
    expect(await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).toMatchObject({ status: "DRAFT", emailedAt: null });
  });

  it("refuses an invalid address, a void invoice, viewers, visitors and other workspaces", async () => {
    const { invoice, organization } = await draft();
    expect((await send(invoice.id, { to: "nope" })).status).toBe(400);
    await db.invoice.update({ where: { id: invoice.id }, data: { status: "VOID" } });
    expect((await send(invoice.id)).status).toBe(409);

    const viewer = await createUser();
    await db.membership.create({ data: { organizationId: organization.id, userId: viewer.id, role: "VIEWER" } });
    await db.user.update({ where: { id: viewer.id }, data: { activeOrganizationId: organization.id } });
    signInAs(viewer);
    expect((await send(invoice.id)).status).toBe(403);
    signInAs((await createUserWithWorkspace()).user);
    expect((await send(invoice.id)).status).toBe(404);
    signInAs(null);
    expect((await send(invoice.id)).status).toBe(401);
    expect(await emails()).toEqual([]);
  });
});
