// Health endpoints against a real database, and analytics events sent by a cron
// run, where no page or browser is involved. PostHog is the provider stub.
// @covers: /api/health/live, /api/health/ready
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as deliveryCron } from "@/app/api/cron/reminder-delivery/route";
import { GET as remindersCron } from "@/app/api/cron/reminders/route";
import { GET as live } from "@/app/api/health/live/route";
import { GET as ready } from "@/app/api/health/ready/route";

import { E2E_SECRETS } from "../../e2e/playwright.env";
import { createInvoice, createUserWithWorkspace, db, request, resetStub, stubRequests, stubUrl, uid, waitFor } from "./harness/fixtures";
import { dueForReminder } from "../../e2e/support/api-factories";

type PosthogBatch = { batch?: Array<{ properties?: Record<string, unknown> }> };

const cron = (path: string) => request(path, { headers: { authorization: `Bearer ${E2E_SECRETS.CRON_SECRET}` } });

describe("health endpoints", () => {
  it("answer 200 while the database is reachable", async () => {
    expect((await live()).status).toBe(200);
    const response = await ready(request("/api/health/ready"));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ok", checks: { db: "ok" } });
  });
});

describe("analytics from a cron run", () => {
  beforeEach(async () => {
    await resetStub();
    vi.stubEnv("ENABLE_TELEMETRY", "true");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_integration");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", `${stubUrl()}/posthog`);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("reports a delivered reminder without the recipient's address", async () => {
    const { user, organization } = await createUserWithWorkspace();
    const email = `int-client+${uid()}@invosmart.test`;
    const client = await db.client.create({ data: { userId: user.id, organizationId: organization.id, name: "Analytics Client", email } });
    await db.invoiceReminderRule.create({
      data: { organizationId: organization.id, name: "3 days before due", offsetDays: -3, channels: ["EMAIL"] },
    });
    await createInvoice({
      userId: user.id,
      organizationId: organization.id,
      dueAt: dueForReminder(-3),
      clientId: client.id,
      client: client.name,
    });

    expect((await remindersCron(cron("/api/cron/reminders"))).status).toBe(200);
    expect((await deliveryCron(cron("/api/cron/reminder-delivery"))).status).toBe(200);

    const event = await waitFor(async () => {
      const sent = (await stubRequests()).filter(({ path }) => path === "/posthog/batch/");
      return sent.find(({ json }) => (json as PosthogBatch).batch?.[0]?.properties?.organizationId === organization.id) ?? null;
    });
    expect(event.json).toMatchObject({
      api_key: "phc_integration",
      batch: [{ event: "invoice_reminder_delivery", properties: { channel: "EMAIL", status: "SENT" } }],
    });
    expect(JSON.stringify(event.json)).not.toContain(email);
  });
});
