import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const next = vi.hoisted(() => ({ after: vi.fn() }));

vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), after: next.after }));

import { captureServerEvent } from "@/lib/server-telemetry";

describe("captureServerEvent", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("ENABLE_TELEMETRY", "true");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_project");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://posthog.test");
    fetchMock.mockReset().mockResolvedValue(new Response("{}"));
    next.after.mockReset().mockImplementation(() => {
      throw new Error("`after` was called outside a request scope");
    });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body as string);

  it("delivers before it resolves when there is no request, as in a script", async () => {
    await captureServerEvent("invoice_paid", { invoiceId: "inv_1", total: 5000 });

    expect(fetchMock.mock.calls[0][0]).toBe("https://posthog.test/batch/");
    expect(sentBody()).toMatchObject({
      api_key: "phc_project",
      batch: [{ event: "invoice_paid", distinct_id: "system", properties: { invoiceId: "inv_1", total: 5000 } }],
    });
  });

  it("keeps the function alive until delivery inside a request, without delaying it", async () => {
    next.after.mockReset();
    let answer: (response: Response) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise<Response>((resolve) => (answer = resolve)));

    await captureServerEvent("invoice_reminder_delivery");

    const [delivery] = next.after.mock.calls[0] as [Promise<void>];
    answer(new Response("{}"));
    await expect(delivery).resolves.toBeUndefined();
  });

  it("leaves personal data out", async () => {
    await captureServerEvent("client_created", { clientId: "c_1", email: "ari@example.com", note: "call ari@example.com" });

    expect(sentBody().batch[0].properties).toMatchObject({ clientId: "c_1", email: "[redacted]", note: "call [email]" });
  });

  it("never throws when PostHog refuses or cannot be reached", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(captureServerEvent("one")).resolves.toBeUndefined();
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(captureServerEvent("two")).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["no project key", { NEXT_PUBLIC_POSTHOG_KEY: "", POSTHOG_API_KEY: "phx_personal" }],
    ["telemetry off", { ENABLE_TELEMETRY: "false" }],
  ])("sends nothing with %s", async (_reason, env) => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    await captureServerEvent("invoice_paid");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
