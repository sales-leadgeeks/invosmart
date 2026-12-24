// The edges of authorization: transport, addresses, a failing database, and
// what next-auth calls back into.
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ verifyApiKey: vi.fn(), logAuditEvent: vi.fn() }));
vi.mock("@/lib/api-keys", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api-keys")>()), verifyApiKey: mocks.verifyApiKey }));
vi.mock("@/lib/audit/auditLogger", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/audit/auditLogger")>()), logAuditEvent: mocks.logAuditEvent }));

import { clearIdempotencyStore, executeIdempotently } from "@/lib/api-v1/idempotency";
import { apiRoute } from "@/lib/api-v1/route";
import { enforceHttps, getClientIp } from "@/lib/security";
import { authOptions } from "@/server/auth";

const from = (url: string, headers: Record<string, string> = {}) => new NextRequest(url, { headers });

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("transport and address", () => {
  it("refuses plain HTTP in production, except on this machine", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const refused = enforceHttps(from("https://app.test/api", { "x-forwarded-proto": "http" }));
    expect(refused?.status).toBe(403);
    expect(enforceHttps(from("https://app.test/api", { "x-forwarded-proto": "https" }))).toBeNull();
    expect(enforceHttps(from("https://app.test/api"))).toBeNull();
    expect(enforceHttps(from("http://localhost/api", { "x-forwarded-proto": "http" }))).toBeNull();

    const handler = vi.fn();
    const response = await apiRoute({ scopes: ["invoices:read"], bucket: "edge" }, handler)(from("https://app.test/api/v1/invoices", { "x-forwarded-proto": "http" }), { params: Promise.resolve({}) });
    expect([response.status, (await response.json()).error.code]).toEqual([403, "HTTPS_REQUIRED"]);
    expect(mocks.verifyApiKey).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("allows it during development", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(enforceHttps(from("http://app.test/api", { "x-forwarded-proto": "http" }))).toBeNull();
  });

  it.each([
    [{ "x-forwarded-for": "203.0.113.7, 10.0.0.1", "x-real-ip": "10.0.0.2" }, "203.0.113.7"],
    [{ "x-forwarded-for": " , 10.0.0.1", "x-real-ip": "10.0.0.2" }, "10.0.0.2"],
    [{}, "unknown"],
  ])("reads the caller's address from %o", (headers, expected) => {
    expect(getClientIp(from("https://app.test/", headers as Record<string, string>))).toBe(expected);
  });
});

describe("the customer API", () => {
  it("does not call a key wrong when the database is down", async () => {
    mocks.verifyApiKey.mockRejectedValue(new Error("connection refused"));
    const handler = vi.fn();
    const response = await apiRoute({ scopes: ["invoices:read"], bucket: "edge" }, handler)(from("https://app.test/api/v1/invoices", { authorization: "Bearer x", "x-request-id": "req-1" }), { params: Promise.resolve({}) });
    expect(response.status).toBe(500);
    expect(response.headers.get("x-request-id")).toBe("req-1");
    expect((await response.json()).error).toMatchObject({ code: "INTERNAL_ERROR" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("forgets the answer to an idempotency key after a day", async () => {
    clearIdempotencyStore();
    vi.useFakeTimers();
    const operation = vi.fn(async () => ({ status: 201, data: { id: "1" } }));
    const send = () => executeIdempotently({ workspaceId: "org-1", namespace: "clients", key: "k", body: { a: 1 }, operation });
    expect((await send()).kind).toBe("executed");
    expect((await send()).kind).toBe("replayed");
    vi.advanceTimersByTime(24 * 60 * 60_000 + 60_001);
    expect((await send()).kind).toBe("executed");
    expect(operation).toHaveBeenCalledTimes(2);
  });
});

describe("next-auth", () => {
  it("never sends anyone to another site after signing in", async () => {
    const redirect = authOptions.callbacks!.redirect!;
    const baseUrl = "https://app.test";
    expect(await redirect({ url: "/app/invoices", baseUrl })).toBe("https://app.test/app/invoices");
    expect(await redirect({ url: "https://app.test/app", baseUrl })).toBe("https://app.test/app");
    for (const url of ["https://evil.test/app", "https://app.test.evil.test", "javascript:alert(1)", "not a url", "//evil.test/x"]) {
      expect(new URL((await redirect({ url, baseUrl })) as string).origin, url).toBe(baseUrl);
    }
  });

  it("records who signed out", async () => {
    await authOptions.events!.signOut!({ token: { sub: "u1", email: "a@b.test" }, session: undefined } as never);
    await authOptions.events!.signOut!({ token: undefined, session: { user: { id: "u2", email: "c@d.test" } } } as never);
    expect(mocks.logAuditEvent.mock.calls.map(([event]) => [event.userId, event.action, event.details.email])).toEqual([
      ["u1", "AUTH_LOGOUT", "a@b.test"],
      ["u2", "AUTH_LOGOUT", "c@d.test"],
    ]);
  });
});
