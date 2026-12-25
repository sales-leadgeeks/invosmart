import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { compareRoute, loadApiPerformance, loadRoutePerformance, loadVitalsTrend, parsePerformanceRange } from "@/lib/monitoring/performance";
import { isPerformanceDataConfigured } from "@/lib/monitoring/posthog-query";

const fetchMock = vi.fn();

const answer = (results: unknown, status = 200) => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ results, columns: [] }), { status }));
const sentQuery = () => JSON.parse(fetchMock.mock.calls[0][1].body as string).query as { kind: string; query: string; values?: Record<string, string> };

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("POSTHOG_API_KEY", "phx_personal");
  vi.stubEnv("POSTHOG_PROJECT_ID", "42");
  vi.stubEnv("POSTHOG_API_HOST", "https://eu.posthog.test/");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("performance data from PostHog", () => {
  it("asks the query API of the project with the personal key", async () => {
    answer([["/help", 12, 900, 1_800, null, null, 400, 700]]);
    expect(await loadRoutePerformance("24h")).toEqual([
      { route: "/help", samples: 12, lcpP50: 900, lcpP95: 1_800, inpP50: null, inpP95: null, fcpP50: 400, fcpP95: 700 },
    ]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://eu.posthog.test/api/projects/42/query/");
    expect(init.headers.Authorization).toBe("Bearer phx_personal");
    expect(sentQuery().kind).toBe("HogQLQuery");
    expect(sentQuery().query).toContain("event = 'web_vital' and timestamp > now() - interval 24 hour");
  });

  it("turns the buckets of the trend into times", async () => {
    answer([["493000", 5, 1, 2, 3, 4, 5, 6]]);
    expect((await loadVitalsTrend("24h"))[0].at).toBe(new Date(493_000 * 3_600_000).toISOString());
  });

  it("counts failed API calls", async () => {
    answer([["GET", "/api/invoices", 10, 100, 300, 2]]);
    expect(await loadApiPerformance("7d")).toEqual([{ method: "GET", path: "/api/invoices", calls: 10, p50: 100, p95: 300, failed: 2 }]);
  });

  it("passes the route as a value, never as part of the query", async () => {
    answer([[60, 70, 4_000, 3_000, null, null]]);
    const route = "/x' or 1=1 --";
    const result = await compareRoute(route, new Date("2026-12-01T10:20:30.999Z"), 48);
    expect(result).toMatchObject({ samplesBefore: 60, samplesAfter: 70, lcpBefore: 4_000, inpAfter: null });
    expect(sentQuery().values).toEqual({ route });
    expect(sentQuery().query).not.toContain("1=1");
    expect(sentQuery().query).toContain("toDateTime('2026-12-01 10:20:30', 'UTC') - interval 48 hour");
  });

  it.each([
    ["an error status", () => answer({}, 500)],
    ["an unexpected answer", () => answer([["/help"]])],
    ["no answer", () => fetchMock.mockRejectedValueOnce(new Error("connect ECONNREFUSED"))],
  ])("reports %s as unavailable instead of inventing numbers", async (_case, arrange) => {
    arrange();
    await expect(loadRoutePerformance("24h")).rejects.toMatchObject({ code: "PERFORMANCE_UNAVAILABLE", status: 502 });
  });

  it("asks nobody while it is not configured", async () => {
    vi.stubEnv("POSTHOG_API_KEY", "");
    expect(isPerformanceDataConfigured()).toBe(false);
    await expect(loadRoutePerformance("24h")).rejects.toMatchObject({ code: "PERFORMANCE_NOT_CONFIGURED", status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to a day for an unknown period", () => {
    expect(parsePerformanceRange("7d")).toBe("7d");
    expect(parsePerformanceRange("90d")).toBe("24h");
    expect(parsePerformanceRange(undefined)).toBe("24h");
  });
});
