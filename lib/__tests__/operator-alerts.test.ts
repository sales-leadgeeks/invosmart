import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendOperatorAlert } from "@/lib/monitoring/operator-alerts";

const fetchMock = vi.fn();
const bodies = () => fetchMock.mock.calls.map(([url, init]) => [url, JSON.parse(init.body as string)]);

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("DISCORD_WEBHOOK_URL", "https://discord.test/hook");
  vi.stubEnv("SLACK_WEBHOOK_URL", "https://slack.test/hook");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("operator alerts", () => {
  it("tells Discord and Slack what happened, without empty details or mentions", async () => {
    await sendOperatorAlert("An address is down", { address: "/api/health", status: null, error: "@everyone timed out" });
    const text = "InvoSmart: An address is down\naddress: /api/health\nerror: @everyone timed out";
    expect(bodies()).toEqual([
      ["https://discord.test/hook", { content: text, allowed_mentions: { parse: [] } }],
      ["https://slack.test/hook", { text }],
    ]);
  });

  it("sends nothing when no channel is configured", async () => {
    vi.stubEnv("DISCORD_WEBHOOK_URL", "");
    vi.stubEnv("SLACK_WEBHOOK_URL", "");
    await sendOperatorAlert("Test");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never throws: a broken channel does not stop the other or the caller", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(new Response("no", { status: 404 }));
    await expect(sendOperatorAlert("Test")).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
