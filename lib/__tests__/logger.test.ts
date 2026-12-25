import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => ({ headers: null as Headers | null }));

vi.mock("next/headers", () => ({
  headers: () => {
    if (!request.headers) throw new Error("`headers` was called outside a request scope");
    return Promise.resolve(request.headers);
  },
}));

import { logger } from "@/lib/logger";

const flushMicrotasks = () => new Promise((resolve) => setImmediate(resolve));

describe("logger", () => {
  const lines: string[] = [];

  beforeEach(() => {
    lines.length = 0;
    request.headers = null;
    for (const method of ["log", "warn", "error"] as const) {
      vi.spyOn(console, method).mockImplementation((line: string) => void lines.push(line));
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("writes one JSON object per line in production", () => {
    vi.stubEnv("NODE_ENV", "production");

    logger.warn("Email was refused", { invoiceId: "inv_1", attempt: 2 });

    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(lines[0]).not.toContain("\n");
    expect(JSON.parse(lines[0])).toEqual({
      time: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      level: "warn",
      message: "Email was refused",
      invoiceId: "inv_1",
      attempt: 2,
    });
  });

  it("adds the id of the current request", async () => {
    vi.stubEnv("NODE_ENV", "production");
    request.headers = new Headers({ "x-request-id": "req-12345678" });

    logger.info("API request", { status: 200 });
    await flushMicrotasks();

    expect(JSON.parse(lines[0])).toMatchObject({ level: "info", requestId: "req-12345678", status: 200 });
  });

  it("writes an error as name, code, message and stack", () => {
    vi.stubEnv("NODE_ENV", "production");

    logger.error("Payment failed", { error: Object.assign(new TypeError("no route to host"), { code: "EHOSTUNREACH" }) });

    expect(JSON.parse(lines[0]).error).toEqual({
      name: "TypeError",
      code: "EHOSTUNREACH",
      message: "no route to host",
      stack: expect.arrayContaining([expect.stringMatching(/^at /)]),
    });
  });

  it("is readable outside production", () => {
    logger.error("Payment failed", { invoiceId: "inv_1", error: new Error("boom") });

    expect(lines[0].split("\n")[0]).toBe('[error] Payment failed invoiceId=inv_1 error={"name":"Error","message":"boom"}');
    expect(lines[0]).toMatch(/\n {4}at /);
  });
});
