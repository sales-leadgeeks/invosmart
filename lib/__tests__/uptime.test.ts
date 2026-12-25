import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type UptimeCheckMock = {
  create: ReturnType<typeof vi.fn>;
  findMany: ReturnType<typeof vi.fn>;
  count: ReturnType<typeof vi.fn>;
};

const { uptimeCheckMock } = vi.hoisted(() => ({
  uptimeCheckMock: {
    create: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
  } as UptimeCheckMock,
}));

vi.mock("@/lib/db", () => ({
  db: {
    uptimeCheck: uptimeCheckMock,
  },
}));

vi.mock("@/lib/monitoring/operator-alerts", () => ({ sendOperatorAlert: vi.fn().mockResolvedValue(undefined) }));

import { sendOperatorAlert } from "@/lib/monitoring/operator-alerts";
import {
  DEFAULT_ENDPOINTS,
  checkEndpoint,
  getUptime24h,
  getUptimeHistory,
  resolveTargetUrl,
  runUptimeChecks,
} from "@/lib/monitoring/uptime";

import { GET as getHealth } from "@/app/api/health/route";
import { GET as getCronUptime } from "@/app/api/cron/uptime/route";

const sendAlertMock = vi.mocked(sendOperatorAlert);

describe("Milestone M6: Uptime Monitoring", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.NEXTAUTH_URL;
    delete process.env.VERCEL_URL;
    delete process.env.UPTIME_MONITORED_ENDPOINTS;
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  describe("Health Check Endpoint (/api/health)", () => {
    it("returns HTTP 200 with status 'ok' and an ISO timestamp", async () => {
      const response = await getHealth(new NextRequest("http://localhost:3000/api/health"));
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toHaveProperty("status", "ok");
      expect(body).toHaveProperty("timestamp");
      expect(new Date(body.timestamp).getTime()).not.toBeNaN();
    });
  });

  describe("Uptime Monitoring Module (lib/monitoring/uptime.ts)", () => {
    describe("resolveTargetUrl", () => {
      it("preserves absolute HTTP/HTTPS URLs", () => {
        expect(resolveTargetUrl("http://example.com/health")).toBe("http://example.com/health");
        expect(resolveTargetUrl("https://api.domain.org/v1")).toBe("https://api.domain.org/v1");
      });

      it("resolves relative path URLs against default or NEXTAUTH_URL base", () => {
        process.env.NEXTAUTH_URL = "http://localhost:3000";
        expect(resolveTargetUrl("/api/health")).toBe("http://localhost:3000/api/health");
        expect(resolveTargetUrl("api/invoices")).toBe("http://localhost:3000/api/invoices");
      });

      it("prefixes the scheme-less VERCEL_URL with https://", () => {
        process.env.VERCEL_URL = "my-app.vercel.app";
        expect(resolveTargetUrl("/api/health?db=1")).toBe("https://my-app.vercel.app/api/health?db=1");
      });

      it("prefers NEXT_PUBLIC_APP_URL, then NEXTAUTH_URL, over VERCEL_URL", () => {
        process.env.VERCEL_URL = "my-app.vercel.app";
        process.env.NEXTAUTH_URL = "https://auth.example.com/";
        expect(resolveTargetUrl("/api/health?db=1")).toBe("https://auth.example.com/api/health?db=1");
        process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
        expect(resolveTargetUrl("/api/health?db=1")).toBe("https://app.example.com/api/health?db=1");
      });

      it("falls back to localhost only when no base URL is configured", () => {
        expect(resolveTargetUrl("/api/health")).toBe("http://localhost:3000/api/health");
      });
    });

    describe("DEFAULT_ENDPOINTS", () => {
      it("contains only relative paths (the deep health check)", () => {
        expect(DEFAULT_ENDPOINTS).toEqual(["/api/health?db=1"]);
        for (const endpoint of DEFAULT_ENDPOINTS) {
          expect(endpoint.startsWith("/")).toBe(true);
        }
      });
    });

    describe("checkEndpoint", () => {
      it("records status UP when endpoint returns HTTP 200 and does NOT trigger webhook alert", async () => {
        const mockFetch = vi.fn().mockResolvedValue({
          status: 200,
          ok: true,
        });
        vi.stubGlobal("fetch", mockFetch);

        const createdDbRecord = {
          id: "check_1",
          url: "http://localhost:3000/api/health",
          name: "Health API",
          statusCode: 200,
          latencyMs: 15,
          status: "UP",
          error: null,
          createdAt: new Date(),
        };
        uptimeCheckMock.create.mockResolvedValue(createdDbRecord);

        const result = await checkEndpoint("http://localhost:3000/api/health", "Health API");

        expect(result.status).toBe("UP");
        expect(result.statusCode).toBe(200);
        expect(result.error).toBeNull();
        expect(uptimeCheckMock.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            url: "http://localhost:3000/api/health",
            name: "Health API",
            statusCode: 200,
            status: "UP",
            error: null,
          }),
        });
        expect(sendAlertMock).not.toHaveBeenCalled();
      });

      it("records status DOWN and dispatches webhook alert when endpoint returns HTTP 500", async () => {
        const mockFetch = vi.fn().mockResolvedValue({
          status: 500,
          ok: false,
        });
        vi.stubGlobal("fetch", mockFetch);

        const createdDbRecord = {
          id: "check_2",
          url: "http://localhost:3000/api/failing",
          name: "http://localhost:3000/api/failing",
          statusCode: 500,
          latencyMs: 25,
          status: "DOWN",
          error: "HTTP status 500",
          createdAt: new Date(),
        };
        uptimeCheckMock.create.mockResolvedValue(createdDbRecord);

        const result = await checkEndpoint("http://localhost:3000/api/failing");

        expect(result.status).toBe("DOWN");
        expect(result.statusCode).toBe(500);
        expect(result.error).toBe("HTTP status 500");
        expect(uptimeCheckMock.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            url: "http://localhost:3000/api/failing",
            statusCode: 500,
            status: "DOWN",
            error: "HTTP status 500",
          }),
        });

        expect(sendAlertMock).toHaveBeenCalledWith("An address is down", {
          address: "http://localhost:3000/api/failing",
          status: 500,
          error: "HTTP status 500",
        });
      });

      it("records status DOWN and dispatches webhook alert when fetch throws network error", async () => {
        const mockFetch = vi.fn().mockRejectedValue(new Error("Connection refused"));
        vi.stubGlobal("fetch", mockFetch);

        uptimeCheckMock.create.mockResolvedValue({
          id: "check_3",
          url: "http://localhost:3000/api/down",
          name: "http://localhost:3000/api/down",
          statusCode: 0,
          latencyMs: 5,
          status: "DOWN",
          error: "Connection refused",
          createdAt: new Date(),
        });

        const result = await checkEndpoint("http://localhost:3000/api/down");

        expect(result.status).toBe("DOWN");
        expect(result.statusCode).toBe(0);
        expect(result.error).toBe("Connection refused");
        expect(sendAlertMock).toHaveBeenCalledWith("An address is down", {
          address: "http://localhost:3000/api/down",
          status: null,
          error: "Connection refused",
        });
      });
    });

    describe("runUptimeChecks", () => {
      it("executes uptime checks for default endpoints when no custom list provided", async () => {
        const mockFetch = vi.fn().mockResolvedValue({ status: 200, ok: true });
        vi.stubGlobal("fetch", mockFetch);
        uptimeCheckMock.create.mockResolvedValue({ id: "check_def", status: "UP" });

        const results = await runUptimeChecks();

        expect(results.length).toBe(DEFAULT_ENDPOINTS.length);
        expect(mockFetch).toHaveBeenCalledTimes(DEFAULT_ENDPOINTS.length);
      });

      it("probes the resolved default on the deployed host, never localhost, when NEXTAUTH_URL is set", async () => {
        process.env.NEXTAUTH_URL = "https://invosmart.example.com";
        const mockFetch = vi.fn().mockResolvedValue({ status: 200, ok: true });
        vi.stubGlobal("fetch", mockFetch);
        uptimeCheckMock.create.mockResolvedValue({ id: "check_host", status: "UP" });

        const results = await runUptimeChecks();

        const fetched = mockFetch.mock.calls.map((call) => String(call[0]));
        expect(fetched).toEqual(["https://invosmart.example.com/api/health?db=1"]);
        expect(fetched.some((url) => url.includes("localhost"))).toBe(false);
        // The configured (relative) value is stored, so history stays comparable.
        expect(results[0].url).toBe("/api/health?db=1");
        expect(uptimeCheckMock.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ url: "/api/health?db=1" }),
        });
      });

      it("reads UPTIME_MONITORED_ENDPOINTS, trimming and dropping empty entries", async () => {
        process.env.NEXTAUTH_URL = "https://invosmart.example.com";
        process.env.UPTIME_MONITORED_ENDPOINTS = " /api/health , ,https://status.example.com/ping,";
        const mockFetch = vi.fn().mockResolvedValue({ status: 200, ok: true });
        vi.stubGlobal("fetch", mockFetch);
        uptimeCheckMock.create.mockResolvedValue({ id: "check_env", status: "UP" });

        await runUptimeChecks();

        expect(mockFetch.mock.calls.map((call) => String(call[0]))).toEqual([
          "https://invosmart.example.com/api/health",
          "https://status.example.com/ping",
        ]);
      });
    });

    describe("getUptimeHistory", () => {
      it("queries db.uptimeCheck.findMany with order desc and specified limit", async () => {
        const mockHistory = [
          { id: "1", url: "http://localhost:3000/api/health", statusCode: 200, latencyMs: 10, status: "UP", createdAt: new Date() },
        ];
        uptimeCheckMock.findMany.mockResolvedValue(mockHistory);

        const history = await getUptimeHistory(20);

        expect(history).toEqual(mockHistory);
        expect(uptimeCheckMock.findMany).toHaveBeenCalledWith({
          orderBy: { createdAt: "desc" },
          take: 20,
        });
      });
    });

    describe("getUptime24h", () => {
      const url = "http://localhost:3000/api/health";

      it("summarises the checks of each address", async () => {
        const checkedAt = new Date();
        const check = (latencyMs: number, status: string, age: number) => ({
          url,
          statusCode: status === "UP" ? 200 : 500,
          latencyMs,
          status,
          createdAt: new Date(checkedAt.getTime() - age),
        });
        uptimeCheckMock.findMany.mockResolvedValue([check(10, "UP", 0), check(30, "UP", 1000), check(50, "DOWN", 2000)]);

        const result = (await getUptime24h()).find((entry) => entry.url === url);

        expect(result).toEqual({
          url,
          latest: { status: "UP", statusCode: 200, latencyMs: 10, checkedAt },
          uptime: 2 / 3,
          averageLatencyMs: 30,
          checks: 3,
        });
      });

      it("claims nothing about an address that was not checked", async () => {
        process.env.UPTIME_MONITORED_ENDPOINTS = "https://example.com/health";
        uptimeCheckMock.findMany.mockResolvedValue([]);
        expect(await getUptime24h()).toEqual([
          { url: "https://example.com/health", latest: null, uptime: null, averageLatencyMs: null, checks: 0 },
        ]);
      });
    });
  });

  describe("/api/cron/uptime", () => {
    const run = (headers?: Record<string, string>) => getCronUptime(new NextRequest("http://localhost:3000/api/cron/uptime?endpoints=http://169.254.169.254/", { headers }));

    it("checks the configured addresses, whatever the request says, and warns about the ones that are down", async () => {
      const mockFetch = vi.fn().mockResolvedValue({ status: 500, ok: false });
      vi.stubGlobal("fetch", mockFetch);
      uptimeCheckMock.create.mockResolvedValue({ id: "check", status: "DOWN" });

      const response = await run();
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ success: true, checked: 1, down: 1 });
      expect(mockFetch).toHaveBeenCalledExactlyOnceWith(resolveTargetUrl(DEFAULT_ENDPOINTS[0]), expect.anything());
      expect(sendAlertMock).toHaveBeenCalledTimes(1);
    });

    it("needs the cron secret", async () => {
      process.env.CRON_SECRET = "supersecretcronkey";
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status: 200, ok: true }));
      uptimeCheckMock.create.mockResolvedValue({ id: "check", status: "UP" });
      expect((await run()).status).toBe(401);
      expect((await run({ authorization: "Bearer supersecretcronkey" })).status).toBe(200);
    });
  });
});
