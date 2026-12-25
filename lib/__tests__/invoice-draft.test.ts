import { describe, expect, it } from "vitest";

import { isAiConfigured, parseInvoiceDraft, parseReceiptDraft } from "@/lib/ai/invoice-draft";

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

describe("parseReceiptDraft", () => {
  const items = [{ name: "Kertas", qty: 2, price: 45_000 }];

  it("adds the printed date, total and tax to the draft", () => {
    expect(parseReceiptDraft(answer({ client: "Toko", currency: "USD", items: [{ name: "Pen", qty: 1, price: 10 }], date: "2026-08-14", total: 11.1, tax: 1.1 }), "IDR")).toMatchObject({
      client: "Toko",
      currency: "USD",
      items: [{ name: "Pen", qty: 1, price: 1_000 }],
      receipt: { date: "2026-08-14", total: 1_110, tax: 110 },
    });
  });

  it("adds up the lines when the total is missing and leaves an unreadable date for the person", () => {
    expect(parseReceiptDraft(answer({ client: "Toko", items, date: "14/08/2026", total: null, tax: "?" }), "IDR").receipt).toEqual({ date: null, total: 90_000, tax: 0 });
  });

  it("ignores a tax larger than the total and refuses an impossible total", () => {
    expect(parseReceiptDraft(answer({ client: "Toko", items, total: 90_000, tax: 100_000 }), "IDR").receipt).toMatchObject({ total: 90_000, tax: 0 });
    expect(() => parseReceiptDraft(answer({ client: "Toko", items, total: 1e20 }), "IDR")).toThrow();
  });
});

describe("isAiConfigured", () => {
  it("needs one non-blank key", () => {
    expect(isAiConfigured({})).toBe(false);
    expect(isAiConfigured({ OPENAI_API_KEY: " " })).toBe(false);
    expect(isAiConfigured({ GEMINI_API_KEY: "k" })).toBe(true);
  });
});
