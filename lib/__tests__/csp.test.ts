import { describe, expect, it, vi } from "vitest";
import {
  buildContentSecurityPolicy,
  createNonce,
  getMidtransEnvironment,
  getSnapScriptUrl,
} from "@/lib/security/csp";

function directive(csp: string, name: string): string[] {
  const found = csp
    .split(";")
    .map((part) => part.trim())
    .find((part) => part === name || part.startsWith(`${name} `));
  expect(found, `directive ${name} should exist`).toBeDefined();
  return found!.split(/\s+/).slice(1);
}

describe("getMidtransEnvironment", () => {
  it("treats SB-Mid keys as sandbox and everything else as production", () => {
    expect(getMidtransEnvironment("SB-Mid-client-abc")).toBe("sandbox");
    expect(getMidtransEnvironment("Mid-client-abc")).toBe("production");
    expect(getMidtransEnvironment("")).toBe("production");
    expect(getMidtransEnvironment(undefined)).toBe("production");
  });
});

describe("buildContentSecurityPolicy", () => {
  const SANDBOX = { NEXT_PUBLIC_MIDTRANS_CLIENT_KEY: "SB-Mid-client-test", NODE_ENV: "production" };
  const page = (env: Record<string, string> = {}) => buildContentSecurityPolicy("bm9uY2U=", { ...SANDBOX, ...env });

  it("produces exactly the expected page policy in production", () => {
    expect(page()).toBe(
      [
        "default-src 'self'",
        "script-src 'self' 'nonce-bm9uY2U=' 'strict-dynamic' https://app.sandbox.midtrans.com",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:",
        "font-src 'self' data:",
        "connect-src 'self'",
        "worker-src 'self'",
        "frame-src 'self' https://app.sandbox.midtrans.com",
        "frame-ancestors 'none'",
        "form-action 'self'",
        "base-uri 'self'",
        "object-src 'none'",
        "upgrade-insecure-requests",
      ].join("; "),
    );
  });

  it("never allows inline scripts, and eval only in development", () => {
    for (const NODE_ENV of ["production", "test", "development"]) {
      const scripts = directive(page({ NODE_ENV }), "script-src");
      expect(scripts).not.toContain("'unsafe-inline'");
      expect(scripts.includes("'unsafe-eval'")).toBe(NODE_ENV === "development");
    }
  });

  it("allows no scripts at all without a nonce", () => {
    expect(directive(buildContentSecurityPolicy(null, SANDBOX), "script-src")).toEqual(["'none'"]);
  });

  it("allows only the Midtrans host of the configured environment, production by default", () => {
    for (const [key, host] of [
      ["SB-Mid-client-test", "https://app.sandbox.midtrans.com"],
      ["Mid-client-test", "https://app.midtrans.com"],
      ["", "https://app.midtrans.com"],
    ]) {
      const csp = page({ NEXT_PUBLIC_MIDTRANS_CLIENT_KEY: key });
      expect(directive(csp, "script-src")).toContain(host);
      expect(directive(csp, "frame-src")).toEqual(["'self'", host]);
    }
  });

  it.each([
    [undefined, ["https://app.posthog.com", "https://*.i.posthog.com"]],
    ["https://eu.i.posthog.com", ["https://eu.i.posthog.com", "https://*.i.posthog.com"]],
    ["https://analytics.example.test/ph", ["https://analytics.example.test"]],
    ["not a url", []],
  ])("allows PostHog at the configured host (%s), and only with a key", (host, expected) => {
    const env = host === undefined ? {} : { NEXT_PUBLIC_POSTHOG_HOST: host };
    const connect = (extra: Record<string, string>) => directive(page({ ...env, ...extra }), "connect-src").slice(1);
    expect(connect({ NEXT_PUBLIC_POSTHOG_KEY: "phc_test" })).toEqual(expected);
    expect(connect({})).toEqual([]);
  });

  it("allows Sentry at the host of the DSN, whatever its region, without the key in it", () => {
    const csp = page({ NEXT_PUBLIC_SENTRY_DSN: "https://publickey@o1.ingest.us.sentry.io/42" });
    expect(directive(csp, "connect-src")).toEqual(["'self'", "https://o1.ingest.us.sentry.io"]);
  });

  it("reads the environment by default", () => {
    vi.stubEnv("NEXT_PUBLIC_MIDTRANS_CLIENT_KEY", "SB-Mid-client-env");
    expect(buildContentSecurityPolicy("n")).toContain("https://app.sandbox.midtrans.com");
    vi.unstubAllEnvs();
  });

  it("creates a different nonce every time", () => {
    const nonces = Array.from({ length: 50 }, createNonce);
    expect(new Set(nonces).size).toBe(50);
    expect(nonces.every((nonce) => /^[A-Za-z0-9+/]{22}==$/.test(nonce))).toBe(true);
  });
});

describe("getSnapScriptUrl", () => {
  it("returns the sandbox snap.js URL for SB-Mid keys", () => {
    expect(getSnapScriptUrl("SB-Mid-client-test")).toBe(
      "https://app.sandbox.midtrans.com/snap/snap.js"
    );
  });

  it("returns the production snap.js URL for other or missing keys", () => {
    expect(getSnapScriptUrl("Mid-client-test")).toBe(
      "https://app.midtrans.com/snap/snap.js"
    );
    expect(getSnapScriptUrl(undefined)).toBe(
      "https://app.midtrans.com/snap/snap.js"
    );
  });

  it("loads snap.js from the same origin the CSP allows in script-src", () => {
    for (const key of ["SB-Mid-client-test", "Mid-client-test"]) {
      const origin = new URL(getSnapScriptUrl(key)).origin;
      expect(directive(buildContentSecurityPolicy("n", { NEXT_PUBLIC_MIDTRANS_CLIENT_KEY: key }), "script-src")).toContain(
        origin
      );
    }
  });
});
