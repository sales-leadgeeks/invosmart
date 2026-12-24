import { describe, expect, it } from "vitest";

import { redactTokens, sentryRedaction } from "@/lib/redact-tokens";

describe("redactTokens", () => {
  it("removes the token from addresses and query strings and keeps the rest", () => {
    const event = {
      url: "https://app.test/auth/reset?token=s3cret-_x",
      from: "https://app.test/share/1?a=1&token=abc.def&action=pay#top",
      query_string: "token=abc",
      sessionTokenCount: 2,
      nested: [{ to: "/auth/verify?token=zzz" }],
    };
    expect(redactTokens(event)).toEqual({
      url: "https://app.test/auth/reset?token=redacted",
      from: "https://app.test/share/1?a=1&token=redacted&action=pay#top",
      query_string: "token=redacted",
      sessionTokenCount: 2,
      nested: [{ to: "/auth/verify?token=redacted" }],
    });
    expect(redactTokens(undefined)).toBeUndefined();
  });

  it("cleans Sentry errors and spans without touching their other fields", () => {
    const exception = { values: [] };
    expect(sentryRedaction.beforeSend({ exception, request: { url: "/x?token=1" }, breadcrumbs: [{ data: { to: "/y?token=2" } }] })).toEqual({
      exception,
      request: { url: "/x?token=redacted" },
      breadcrumbs: [{ data: { to: "/y?token=redacted" } }],
    });
    expect(sentryRedaction.beforeSendSpan({ name: "GET /x?token=1", attributes: { "url.full": "http://a/x?token=1" }, status: "ok" })).toEqual({
      name: "GET /x?token=redacted",
      attributes: { "url.full": "http://a/x?token=redacted" },
      status: "ok",
    });
  });
});
