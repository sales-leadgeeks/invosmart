import { describe, expect, it } from "vitest";

import { callbackPath } from "@/lib/auth/callback-url";

const ORIGIN = "https://app.test";

describe("callbackPath", () => {
  it.each([
    ["/app/invoices?status=PAID", "/app/invoices?status=PAID"],
    [`${ORIGIN}/app/workspace-invitations/accept?token=t`, "/app/workspace-invitations/accept?token=t"],
    [undefined, "/app/dashboard"],
    ["", "/app/dashboard"],
    ["https://evil.test/app", "/app/dashboard"],
    ["//evil.test/app", "/app/dashboard"],
    ["/\\evil.test", "/app/dashboard"],
    ["/.//evil.test/login", "/app/dashboard"],
    [`${ORIGIN}//evil.test/login`, "/app/dashboard"],
    ["javascript:alert(1)", "/app/dashboard"],
    ["/api/account/sessions", "/app/dashboard"],
    ["http://", "/app/dashboard"],
  ])("%s -> %s", (value, expected) => expect(callbackPath(value, ORIGIN)).toBe(expected));
});
