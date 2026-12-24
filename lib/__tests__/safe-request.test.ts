import { afterEach, describe, expect, it, vi } from "vitest";

import { isPublicAddress } from "@/lib/net/public-address";
import { createPublicLookup, parsePublicUrl, UnsafeUrlError } from "@/lib/net/safe-request";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isPublicAddress", () => {
  it.each(["8.8.8.8", "1.1.1.1", "172.15.0.1", "172.32.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"])("allows %s", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.1.1",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "64:ff9b::7f00:1",
    "fc00::1",
    "fe80::1",
    "2001:db8::1",
    "2002:7f00:1::",
    "not-an-ip",
  ])("blocks %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });
});

describe("parsePublicUrl", () => {
  it("accepts https on a public host", () => {
    expect(parsePublicUrl("https://hooks.example.com:8443/in?x=1").host).toBe("hooks.example.com:8443");
  });

  it.each([
    "http://example.com",
    "ftp://example.com",
    "https://user:pass@example.com",
    "https://localhost/x",
    "https://127.0.0.1",
    "https://2130706433",
    "https://0x7f.1",
    "https://[::1]",
    "https://[::ffff:127.0.0.1]",
    "https://169.254.169.254/latest/meta-data",
    "https://metadata.google.internal",
    "https://printer.local",
    "https://intranet",
    "nope",
  ])("refuses %s", (value) => {
    expect(() => parsePublicUrl(value)).toThrow(UnsafeUrlError);
  });
});

describe("connection checks", () => {
  const resolveWith = (addresses: string[]) => {
    const resolver = ((_name: string, _options: unknown, done: (error: null, list: Array<{ address: string; family: number }>) => void) =>
      done(null, addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })))) as never;
    return new Promise<{ error: Error | null; address: unknown }>((resolve) =>
      createPublicLookup(resolver)("hooks.example.com", {}, (error, address) => resolve({ error, address })),
    );
  };

  it("checks the address the socket connects to", async () => {
    expect(await resolveWith(["93.184.215.14"])).toEqual({ error: null, address: "93.184.215.14" });
    expect((await resolveWith(["10.0.0.5"])).error).toBeInstanceOf(UnsafeUrlError);
    // One private answer among public ones is a rebinding attempt.
    expect((await resolveWith(["93.184.215.14", "127.0.0.1"])).error).toBeInstanceOf(UnsafeUrlError);
    expect((await resolveWith([])).error).toBeInstanceOf(UnsafeUrlError);
  });

  it("reaches the e2e stub only while its variable is set", async () => {
    expect(() => parsePublicUrl("http://127.0.0.1:4010/hook")).toThrow(UnsafeUrlError);
    vi.stubEnv("INVOSMART_E2E_PROVIDER_BASE_URL", "http://127.0.0.1:4010");
    expect(parsePublicUrl("http://127.0.0.1:4010/hook").pathname).toBe("/hook");
    expect(() => parsePublicUrl("http://127.0.0.1:4011/hook")).toThrow(UnsafeUrlError);
  });
});
