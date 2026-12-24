import { describe, expect, it } from "vitest";

import { isAiConfigured, parseInvoiceDraft } from "@/lib/ai/invoice-draft";

const answer = (value: unknown) => `Here you go:\n\`\`\`json\n${JSON.stringify(value)}\n\`\`\``;

describe("parseInvoiceDraft", () => {
  it("converts the model's major units to minor units in the stated currency", () => {
    expect(
      parseInvoiceDraft(
        answer({ client: " Acme ", currency: "usd", items: [{ name: "Logo", qty: 2, price: 10.5 }], dueAt: "2026-12-31T00:00:00+07:00", notes: "" }),
        "IDR",
      ),
    ).toEqual({
      client: "Acme",
      currency: "USD",
      items: [{ name: "Logo", qty: 2, price: 1_050 }],
      dueAt: "2026-12-30T17:00:00.000Z",
      notes: null,
    });
  });

  it("falls back to the workspace currency and tolerates bad optional fields", () => {
    expect(
      parseInvoiceDraft(answer({ client: null, currency: "XXX", items: [{ name: "Kopi", qty: 1, price: 25_000 }], dueAt: "besok" }), "IDR"),
    ).toEqual({ client: "", currency: "IDR", items: [{ name: "Kopi", qty: 1, price: 25_000 }], dueAt: null, notes: null });
  });

  it("turns a fractional quantity into one line with the right amount", () => {
    const { items } = parseInvoiceDraft(answer({ client: "A", currency: "USD", items: [{ name: "Work", qty: 1.5, price: 80 }] }), "USD");
    expect(items).toEqual([{ name: "Work (1.5 × 80.00)", qty: 1, price: 12_000 }]);
  });

  it.each([["no json here"], [answer({ client: "A", items: [] })], [answer({ client: "A", items: [{ name: "x", qty: 1, price: 1e20 }] })], ["{broken"]])(
    "rejects %s",
    (content) => {
      expect(() => parseInvoiceDraft(content, "IDR")).toThrow();
    },
  );
});

describe("isAiConfigured", () => {
  it("needs one non-blank key", () => {
    expect(isAiConfigured({})).toBe(false);
    expect(isAiConfigured({ OPENAI_API_KEY: " " })).toBe(false);
    expect(isAiConfigured({ GEMINI_API_KEY: "k" })).toBe(true);
  });
});
