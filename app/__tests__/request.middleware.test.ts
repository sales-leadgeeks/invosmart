import { NextRequest, type NextFetchEvent } from "next/server";
import { describe, expect, it } from "vitest";

import middleware, { config } from "@/middleware";

const run = (path: string, headers: Record<string, string> = {}, method = "GET") =>
  middleware(new NextRequest(`http://localhost:3000${path}`, { method, headers }), {} as NextFetchEvent);

/** What Next hands to the route: the request header the middleware overrides. */
const forwardedId = (response: Response) => response.headers.get("x-middleware-request-x-request-id");

describe("request id", () => {
  it.each(["/", "/share/inv_1", "/app/dashboard", "/api/health", "/api/auth/session"])("is created and forwarded for %s", async (path) => {
    const response = await run(path);
    const id = response.headers.get("x-request-id");
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(forwardedId(response)).toBe(id);
  });

  it("keeps a well-formed id from a proxy and replaces anything else", async () => {
    expect(forwardedId(await run("/api/health", { "x-request-id": "edge-0123456789" }))).toBe("edge-0123456789");
    expect(forwardedId(await run("/api/health", { "x-request-id": 'x" level="error' }))).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("reaches signed webhooks, which skip CSRF", async () => {
    const response = await run("/api/webhooks/resend", {}, "POST");
    expect(forwardedId(response)).toBe(response.headers.get("x-request-id"));
  });

  it("gives public pages no CSRF cookie", async () => {
    expect((await run("/share/inv_1")).headers.get("set-cookie")).toBeNull();
    expect((await run("/api/health")).headers.get("set-cookie")).toContain("csrf-token");
  });
});

describe("caching of API answers", () => {
  it.each([
    ["GET", "/api/invoices", "private, no-store"],
    ["GET", "/api/openapi.json", null],
    ["GET", "/app/invoices", null],
  ])("%s %s: %s", async (method, path, expected) => {
    expect((await run(path, {}, method)).headers.get("cache-control")).toBe(expected);
  });
});

describe("matcher", () => {
  const pages = new RegExp(`^${config.matcher[2]}$`);

  it.each(["/", "/privacy", "/share/inv_1", "/auth/login"])("includes %s", (path) => expect(pages.test(path)).toBe(true));
  it.each(["/sw.js", "/icon.svg", "/robots.txt", "/_next/static/chunk.js"])("skips %s", (path) => expect(pages.test(path)).toBe(false));
});
