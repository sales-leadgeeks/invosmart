import { describe, expect, it } from "vitest";

import { codeAt, createTotpSecret, fromBase32, matchTotp, stepAt, toBase32, totpUri } from "@/lib/auth/totp";

// RFC 6238 appendix B and RFC 4226 appendix D: key "12345678901234567890", SHA-1.
const KEY = Buffer.from("12345678901234567890");
const SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("TOTP", () => {
  it.each([
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ])("matches the RFC 6238 vector for second %i", (second, code) => {
    expect(codeAt(KEY, stepAt(second * 1000), 8)).toBe(code);
  });

  it("matches the RFC 4226 vectors", () => {
    expect(Array.from({ length: 10 }, (_, counter) => codeAt(KEY, counter))).toEqual([
      "755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489",
    ]);
  });

  it("encodes base32 as in RFC 4648 and creates 160-bit secrets", () => {
    expect(toBase32(KEY)).toBe(SECRET);
    expect(toBase32(Buffer.from("fooba"))).toBe("MZXW6YTB");
    expect(fromBase32(SECRET)).toEqual(KEY);
    expect(createTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);
    expect(createTotpSecret()).not.toBe(createTotpSecret());
  });

  it("accepts the code of the current step and one step around it, and says which", () => {
    const now = 1_111_111_111_000;
    const step = stepAt(now);
    for (const offset of [-1, 0, 1]) expect(matchTotp(SECRET, codeAt(KEY, step + offset), now)).toBe(step + offset);
    for (const offset of [-2, 2]) expect(matchTotp(SECRET, codeAt(KEY, step + offset), now)).toBeNull();
    for (const bad of ["", "12345", "1234567", "12345a", "５５５５５５"]) expect(matchTotp(SECRET, bad, now)).toBeNull();
  });

  it("builds the address authenticator apps read", () => {
    const uri = new URL(totpUri(SECRET, "rani+a@example.test"));
    expect(decodeURIComponent(uri.pathname)).toBe("/InvoSmart:rani+a@example.test");
    expect(Object.fromEntries(uri.searchParams)).toEqual({ secret: SECRET, issuer: "InvoSmart" });
  });
});
