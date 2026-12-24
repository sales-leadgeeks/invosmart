import { createHash } from "node:crypto";

import { GET } from "@/app/offline.html/route";
import nextConfig from "@/next.config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { config, handleCsrfAndResponse } from "@/middleware";
import {
  getCsrfCookieName,
  CSRF_HEADER_NAME,
  generateCsrfToken,
} from "@/lib/security/csrf";

const headersFor = async (source: string) => {
  const entry = (await nextConfig.headers?.())?.find((candidate) => candidate.source === source);
  return Object.fromEntries((entry?.headers ?? []).map(({ key, value }) => [key, value]));
};

describe("security headers", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("are set on every path, with HSTS in production only", async () => {
    const common = {
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), geolocation=(), microphone=(), usb=()",
      "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    };
    expect(await headersFor("/(.*)")).toEqual(common);
    vi.stubEnv("NODE_ENV", "production");
    expect(await headersFor("/(.*)")).toEqual({ ...common, "Strict-Transport-Security": "max-age=63072000" });
  });

  it("let API answers and files run no scripts", async () => {
    for (const source of ["/api/:path*", "/:file((?!offline\\.html$)[^/]+\\.[a-z0-9]+)"]) {
      expect((await headersFor(source))["Content-Security-Policy"]).toContain("script-src 'none'");
    }
  });

  it("names the one script of the offline page by its hash", async () => {
    const response = GET();
    const script = /<script>([\s\S]*?)<\/script>/.exec(await response.text())![1];
    expect(response.headers.get("content-security-policy")).toContain(`script-src 'sha256-${createHash("sha256").update(script).digest("base64")}';`);
  });
});

describe("page policy from the middleware", () => {
  const policyOf = (path: string) => {
    const response = handleCsrfAndResponse(new NextRequest(`http://localhost:3000${path}`));
    return { sent: response.headers.get("Content-Security-Policy"), rendered: response.headers.get("x-middleware-request-content-security-policy") };
  };

  it("gives each request its own nonce and hands Next the same policy it sends", () => {
    const [first, second] = [policyOf("/auth/login"), policyOf("/auth/login")];
    expect(first.sent).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(first.rendered).toBe(first.sent);
    expect(second.sent).not.toBe(first.sent);
  });

  it("leaves API answers to next.config.ts", () => {
    expect(policyOf("/api/health").sent).toBeNull();
  });

  it.each([
    ["/", true],
    ["/auth/login", true],
    ["/app/invoices", true],
    ["/app/file.with.dots", true],
    ["/share/abc", true],
    ["/api/invoices", true],
    ["/_next/static/chunks/main.js", false],
    ["/_next/image", false],
    ["/sw.js", false],
    ["/manifest.json", false],
  ])("runs for %s: %s", (path, expected) => {
    const matches = config.matcher.some((pattern) =>
      new RegExp(`^${pattern.replace("/:path*", "(?:/.*)?")}$`).test(path),
    );
    expect(matches).toBe(expected);
  });
});

describe("Middleware CSRF Validation", () => {
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it("returns 403 Forbidden for mutating POST request without CSRF token in development mode", async () => {
    process.env.NODE_ENV = "development";
    const req = new NextRequest("http://localhost:3000/api/invoices", {
      method: "POST",
    });

    const res = handleCsrfAndResponse(req);
    expect(res.status).toBe(403);

    const body = await res.json();
    expect(body).toEqual({ error: "Invalid or missing CSRF token" });
  });

  it("returns 403 Forbidden for mutating POST request with mismatched CSRF token in development mode", async () => {
    process.env.NODE_ENV = "development";
    const req = new NextRequest("http://localhost:3000/api/invoices", {
      method: "POST",
      headers: {
        [CSRF_HEADER_NAME]: "invalid-header-token-1234567890123456789012345678901234567890",
        cookie: `${getCsrfCookieName()}=different-cookie-token-123456789012345678901234567890`,
      },
    });

    const res = handleCsrfAndResponse(req);
    expect(res.status).toBe(403);
  });

  it("allows mutating POST request with valid matching CSRF token in development mode", async () => {
    process.env.NODE_ENV = "development";
    const token = generateCsrfToken();
    const req = new NextRequest("http://localhost:3000/api/invoices", {
      method: "POST",
      headers: {
        [CSRF_HEADER_NAME]: token,
        cookie: `${getCsrfCookieName()}=${token}`,
      },
    });

    const res = handleCsrfAndResponse(req);
    expect(res.status).toBe(200);
  });

  it("exempts /api/auth/* routes from CSRF validation even on mutating POST request", async () => {
    process.env.NODE_ENV = "development";
    const req = new NextRequest("http://localhost:3000/api/auth/callback/credentials", {
      method: "POST",
    });

    const res = handleCsrfAndResponse(req);
    expect(res.status).toBe(200);
  });

  it("exempts versioned API-key requests from browser CSRF validation", async () => {
    process.env.NODE_ENV = "development";
    const req = new NextRequest("http://localhost:3000/api/v1/invoices", {
      method: "POST",
      headers: { authorization: "Bearer inv_live_0123456789abcdef_secret" },
    });

    const res = handleCsrfAndResponse(req);
    expect(res.status).toBe(200);
  });

  it("exempts validation when process.env.NODE_ENV === 'test'", async () => {
    process.env.NODE_ENV = "test";
    const req = new NextRequest("http://localhost:3000/api/invoices", {
      method: "POST",
    });

    const res = handleCsrfAndResponse(req);
    expect(res.status).toBe(200);
  });

  it("ensures CSRF cookie is set on outgoing response when missing", async () => {
    process.env.NODE_ENV = "development";
    const req = new NextRequest("http://localhost:3000/api/public", {
      method: "GET",
    });

    const res = handleCsrfAndResponse(req);
    expect(res.status).toBe(200);
    const cookieHeader = res.headers.get("set-cookie");
    expect(cookieHeader).toBeDefined();
    expect(cookieHeader).toContain(getCsrfCookieName());
  });

  it("issues the CSRF cookie readable by JS (no HttpOnly), SameSite=Lax, Path=/", async () => {
    process.env.NODE_ENV = "development";
    const req = new NextRequest("http://localhost:3000/api/public", {
      method: "GET",
    });

    const res = handleCsrfAndResponse(req);
    const cookieHeader = res.headers.get("set-cookie") ?? "";
    expect(cookieHeader).toMatch(new RegExp(`${getCsrfCookieName()}=[0-9a-f]{64}`));
    expect(cookieHeader).not.toMatch(/httponly/i);
    expect(cookieHeader).toMatch(/samesite=lax/i);
    expect(cookieHeader).toMatch(/path=\//i);
    expect(cookieHeader).not.toMatch(/;\s*secure/i);
  });

  it("marks the CSRF cookie Secure in production", async () => {
    process.env.NODE_ENV = "production";
    const req = new NextRequest("http://localhost:3000/api/public", {
      method: "GET",
    });

    const res = handleCsrfAndResponse(req);
    const cookieHeader = res.headers.get("set-cookie") ?? "";
    expect(cookieHeader).toMatch(/;\s*secure/i);
    expect(cookieHeader).not.toMatch(/httponly/i);
  });

  it("does not reissue the CSRF cookie when one is already present", async () => {
    process.env.NODE_ENV = "development";
    const req = new NextRequest("http://localhost:3000/api/public", {
      method: "GET",
      headers: { cookie: `${getCsrfCookieName()}=existing-token` },
    });

    const res = handleCsrfAndResponse(req);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it.each(["PUT", "PATCH", "DELETE"])(
    "rejects %s without a CSRF token and accepts it with a matching token",
    async (method) => {
      process.env.NODE_ENV = "development";
      const rejected = handleCsrfAndResponse(
        new NextRequest("http://localhost:3000/api/invoices/1", { method })
      );
      expect(rejected.status).toBe(403);

      const token = generateCsrfToken();
      const accepted = handleCsrfAndResponse(
        new NextRequest("http://localhost:3000/api/invoices/1", {
          method,
          headers: {
            [CSRF_HEADER_NAME]: token,
            cookie: `${getCsrfCookieName()}=${token}`,
          },
        })
      );
      expect(accepted.status).toBe(200);
    }
  );
});
