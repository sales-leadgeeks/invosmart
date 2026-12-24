import { describe, expect, it } from "vitest";

import { buildAccountEmail, type AccountEmailKind } from "@/lib/email/account-email";

const KINDS: AccountEmailKind[] = ["confirm", "reset", "signInWithGoogle", "accountExists", "passwordChanged", "emailChanged", "twoFactorEnabled", "twoFactorDisabled"];
const url = "https://app.test/auth/reset?token=abc";

describe("account emails", () => {
  it.each(KINDS.flatMap((kind) => (["en", "id"] as const).map((locale) => [kind, locale] as const)))("%s (%s) has every text and the link", (kind, locale) => {
    const { subject, html, text } = buildAccountEmail({ kind, locale, name: "Rani", url, hours: 1, newEmail: "new@example.test" });
    for (const part of [subject, html, text]) {
      expect(part).not.toMatch(/accountEmail\.|email\.greeting|\{\w+\}/);
    }
    expect(text).toContain(url);
    expect(text).toContain(locale === "id" ? "Halo Rani," : "Hello Rani,");
    expect(html).toContain(`lang="${locale}"`);
  });

  it("escapes a name that contains markup and greets an account without a name", () => {
    expect(buildAccountEmail({ kind: "confirm", locale: "en", name: "<img src=x>", url }).html).not.toContain("<img");
    expect(buildAccountEmail({ kind: "confirm", locale: "en", name: null, url }).text).toContain("Hello,");
  });
});
