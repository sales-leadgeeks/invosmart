import { describe, expect, it } from "vitest";

import { createDraft, emptyLine, parseDiscount, parseDraft, previewAmounts, taxOptions, type DocumentDraft } from "@/lib/documents/draft";

const PPN = { name: "PPN", rateBps: 1_100 };
const SERVICE = { name: "Service", rateBps: 500 };
const options = taxOptions([PPN, SERVICE], [], []);

const draft = (overrides: Partial<DocumentDraft> = {}): DocumentDraft => ({
  ...createDraft({ client: "PT Maju", currency: "USD", taxes: [PPN], taxInclusive: false }),
  lines: [{ ...emptyLine(), name: "Design", qty: "2", price: "10.50" }],
  ...overrides,
});

describe("parseDraft", () => {
  it("turns typed text into minor units with the document taxes", () => {
    const result = parseDraft(draft(), options);
    expect(result).toMatchObject({
      ok: true,
      payload: { client: "PT Maju", currency: "USD", items: [{ name: "Design", qty: 2, price: 1_050 }], taxes: [PPN], discount: null, notes: null },
      amounts: { subtotal: 2_100, tax: 231, total: 2_331 },
    });
  });

  it("reports each bad field by line and ignores a trailing empty row", () => {
    const bad = { ...emptyLine(), name: " ", qty: "1.5", price: "10.505x", discount: "abc" };
    const result = parseDraft(draft({ client: " ", lines: [draft().lines[0], bad, emptyLine()] }), options);
    expect(result).toEqual({
      ok: false,
      errors: {
        client: "documents.errors.clientRequired",
        lines: {
          [bad.key]: {
            name: "documents.errors.itemName",
            qty: "documents.errors.quantity",
            price: "documents.errors.price",
            discount: "documents.errors.discount",
          },
        },
      },
    });
  });

  it("requires at least one item", () => {
    const result = parseDraft(draft({ lines: [emptyLine()] }), options);
    expect(result.ok).toBe(false);
  });

  it("applies line and document discounts and line taxes", () => {
    const result = parseDraft(
      draft({
        lines: [
          { ...emptyLine(), name: "A", qty: "1", price: "100", discount: "10%" },
          { ...emptyLine(), name: "B", qty: "1", price: "100", taxes: "none" },
          { ...emptyLine(), name: "C", qty: "1", price: "100", taxes: "500:Service" },
        ],
        discount: "29",
      }),
      options,
    );
    expect(result).toMatchObject({
      ok: true,
      payload: {
        items: [{ name: "A", discount: { type: "PERCENT", value: 1_000 } }, { name: "B", taxes: [] }, { name: "C", taxes: [SERVICE] }],
        discount: { type: "AMOUNT", value: 2_900 },
      },
      amounts: { subtotal: 29_000, discount: 2_900 },
    });
  });

  it("refuses totals that are too large", () => {
    const line = { ...emptyLine(), name: "A", qty: "1000000", price: "9999999999" };
    expect(parseDraft(draft({ lines: [line] }), options)).toMatchObject({ ok: false, errors: { form: "documents.errors.tooLarge" } });
    expect(previewAmounts(draft({ lines: [line] }), options)).toBeNull();
  });
});

describe("createDraft", () => {
  it("reads a stored document back to the same payload", () => {
    const stored = {
      client: "PT Maju",
      clientId: "c1",
      currency: "EUR",
      items: [
        { name: "A", qty: 1, price: 1_999, taxes: [PPN] },
        { name: "B", qty: 3, price: 500, taxes: [PPN], discount: { type: "PERCENT" as const, value: 1_250 } },
        { name: "C", qty: 1, price: 100, taxes: [] },
        { name: "D", qty: 1, price: 100, taxes: [PPN, SERVICE] },
      ],
      taxes: [PPN, SERVICE],
      taxInclusive: true,
      discount: { type: "AMOUNT" as const, value: 250 },
      notes: "Hi",
    };
    const form = createDraft(stored);
    expect(form.taxes).toEqual(["1100:PPN"]);
    expect(form.lines.map((line) => line.taxes)).toEqual(["document", "document", "none", "1100:PPN|500:Service"]);
    const parsed = parseDraft(form, taxOptions([], stored.items, stored.taxes));
    expect(parsed).toMatchObject({
      ok: true,
      payload: {
        ...stored,
        taxes: [PPN],
        items: [{ name: "A", qty: 1, price: 1_999 }, { name: "B", discount: { type: "PERCENT", value: 1_250 } }, { name: "C", taxes: [] }, { name: "D", taxes: [PPN, SERVICE] }],
      },
    });
  });
});

describe("parseDiscount", () => {
  it.each([
    ["", null],
    ["0%", null],
    ["10%", { type: "PERCENT", value: 1_000 }],
    ["12,5 %", { type: "PERCENT", value: 1_250 }],
    ["5.25", { type: "AMOUNT", value: 525 }],
    ["101%", undefined],
    ["-5", undefined],
  ])("reads %s", (text, expected) => {
    expect(parseDiscount(text, "USD")).toEqual(expected);
  });
});
