import { describe, expect, it } from "vitest";

import { redact, redactText, serializeError } from "@/lib/redact";

describe("redactText", () => {
  it.each([
    ["Recipient ari.w+test@example.co.id bounced", "Recipient [email] bounced"],
    ["GET /share/inv_1?token=eyJpbnYi.abc&action=pay", "GET /share/inv_1?token=[redacted]&action=pay"],
    ["Authorization: Bearer inv_live_0123456789abcdef_secret", "Authorization: Bearer [redacted]"],
    ["Invalid API Key provided: sk_live_51Habcdefgh", "Invalid API Key provided: [redacted]"],
    ["signed with whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", "signed with [redacted]"],
    ["POST https://hooks.slack.com/services/T0/B0/secret failed", "POST https://hooks.slack.com/[redacted] failed"],
    ["postgresql://app:hunter2@db.internal:5432/app", "postgresql://[redacted]@db.internal:5432/app"],
    ["key SB-Mid-server-abcdefgh12345", "key [redacted]"],
  ])("cleans %s", (input, output) => {
    expect(redactText(input)).toBe(output);
  });

  it("shortens a message that quotes a whole file", () => {
    expect(redactText("a".repeat(100_000))).toHaveLength(2_001);
  });

  it.each(["Invoice INV-2026-0001 was sent", "status 503 after 2000 ms", "/api/invoices/cmabc123/payments"])("keeps %s", (text) => {
    expect(redactText(text)).toBe(text);
  });
});

describe("redact", () => {
  it("replaces values by key at any depth and keeps the rest", () => {
    expect(
      redact({
        invoiceId: "inv_1",
        recipientEmail: "ari@example.com",
        request: { headers: { Cookie: "a=b" }, apiKey: "x", retries: 3 },
        list: [{ password: "x" }, "ari@example.com"],
        nothing: { token: null },
      }),
    ).toEqual({
      invoiceId: "inv_1",
      recipientEmail: "[redacted]",
      request: { headers: { Cookie: "[redacted]" }, apiKey: "[redacted]", retries: 3 },
      list: [{ password: "[redacted]" }, "[email]"],
      nothing: { token: null },
    });
  });

  it("stops at deeply nested and circular values", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(JSON.stringify(redact(circular))).toContain("[nested]");
  });
});

describe("serializeError", () => {
  it("drops Prisma messages, which quote query arguments", () => {
    const error = Object.assign(new Error('Invalid value for argument `name`: "PT Rahasia"'), {
      name: "PrismaClientKnownRequestError",
      code: "P2002",
    });
    const result = serializeError(error);
    expect(result).toMatchObject({ name: "PrismaClientKnownRequestError", code: "P2002" });
    expect(JSON.stringify(result)).not.toContain("Rahasia");
  });

  it("accepts anything that was thrown", () => {
    expect(serializeError("no answer from ari@example.com")).toEqual({ name: "string", message: "no answer from [email]" });
    expect(serializeError({ reason: "x" })).toEqual({ name: "object", message: { reason: "x" } });
  });
});
