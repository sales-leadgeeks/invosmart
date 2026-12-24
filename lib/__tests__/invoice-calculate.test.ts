import { describe, expect, it } from "vitest";

import { allocate, calculateInvoice, formatRate, InvoiceAmountError, type InvoiceAmountsInput, type TaxRef } from "@/lib/invoices/calculate";

const PPN: TaxRef = { name: "PPN", rateBps: 1_100 };
const SERVICE: TaxRef = { name: "Service", rateBps: 500 };
const line = (qty: number, price: number, extra: Partial<InvoiceAmountsInput["items"][number]> = {}) => ({ name: "x", qty, price, ...extra });

describe("calculateInvoice", () => {
  it("adds tax on top of exclusive prices", () => {
    expect(calculateInvoice({ items: [line(2, 500_000)], taxes: [PPN] })).toEqual({
      subtotal: 1_000_000,
      discount: 0,
      tax: 110_000,
      total: 1_110_000,
      taxes: [{ ...PPN, base: 1_000_000, amount: 110_000 }],
      lines: [1_000_000],
    });
  });

  it("takes tax out of inclusive prices without changing the total", () => {
    const result = calculateInvoice({ items: [line(1, 111_000)], taxes: [PPN], taxInclusive: true });
    expect(result).toMatchObject({ subtotal: 111_000, tax: 11_000, total: 111_000 });
    expect(result.taxes).toEqual([{ ...PPN, base: 100_000, amount: 11_000 }]);
  });

  it("charges no tax without taxes, and none on a line marked untaxed", () => {
    expect(calculateInvoice({ items: [line(1, 100)], taxes: [] })).toMatchObject({ tax: 0, total: 100, taxes: [] });
    expect(calculateInvoice({ items: [line(1, 100), line(1, 900, { taxes: [] })], taxes: [PPN] })).toMatchObject({
      tax: 11,
      total: 1_011,
      taxes: [{ ...PPN, base: 100, amount: 11 }],
    });
  });

  it("applies several taxes and per-line overrides, one entry per rate", () => {
    const result = calculateInvoice({
      items: [line(1, 10_000), line(1, 20_000, { taxes: [PPN, SERVICE] }), line(1, 30_000, { taxes: [SERVICE] })],
      taxes: [PPN],
    });
    expect(result.taxes).toEqual([
      { ...PPN, base: 30_000, amount: 3_300 },
      { ...SERVICE, base: 50_000, amount: 2_500 },
    ]);
    expect(result.total).toBe(60_000 + 3_300 + 2_500);
  });

  it("applies line discounts, then the invoice discount, then tax on what remains", () => {
    const result = calculateInvoice({
      items: [line(1, 100_000, { discount: { type: "PERCENT", value: 1_000 } }), line(1, 60_000, { discount: { type: "AMOUNT", value: 10_000 } })],
      taxes: [PPN],
      discount: { type: "PERCENT", value: 500 },
    });
    expect(result.lines).toEqual([90_000, 50_000]);
    expect(result).toMatchObject({ subtotal: 140_000, discount: 7_000, tax: 14_630, total: 147_630 });
  });

  it("spreads the invoice discount over taxed and untaxed lines", () => {
    const result = calculateInvoice({
      items: [line(1, 50_000), line(1, 50_000, { taxes: [] })],
      taxes: [PPN],
      discount: { type: "AMOUNT", value: 10_000 },
    });
    expect(result.taxes).toEqual([{ ...PPN, base: 45_000, amount: 4_950 }]);
    expect(result.total).toBe(94_950);
  });

  it("never discounts below zero", () => {
    expect(
      calculateInvoice({ items: [line(1, 100, { discount: { type: "AMOUNT", value: 500 } }), line(1, 50)], taxes: [PPN], discount: { type: "AMOUNT", value: 999 } }),
    ).toMatchObject({ subtotal: 50, discount: 50, tax: 0, total: 0 });
  });

  it("rounds cents half up, once per rate", () => {
    // 3 x 0.33 = 0.99 at 10% is 0.099, so 0.10; per-line rounding would give 0.09.
    expect(calculateInvoice({ items: [line(1, 33), line(1, 33), line(1, 33)], taxes: [{ name: "T", rateBps: 1_000 }] }).tax).toBe(10);
    expect(calculateInvoice({ items: [line(1, 5)], taxes: [{ name: "T", rateBps: 1_000 }] }).tax).toBe(1);
  });

  it("refuses amounts that cannot be stored exactly", () => {
    expect(() => calculateInvoice({ items: [line(1_000_000, 999_999_999_999)], taxes: [] })).toThrow(InvoiceAmountError);
    expect(() => calculateInvoice({ items: [line(1, 999_999_999_999_999)], taxes: [PPN] })).toThrow(InvoiceAmountError);
  });

  it("keeps its identities for many random invoices", () => {
    let seed = 42;
    const random = (max: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed % max;
    };
    for (let round = 0; round < 2_000; round += 1) {
      const taxInclusive = random(2) === 1;
      const pool = [PPN, SERVICE, { name: "Kota", rateBps: 1 + random(3_000) }];
      const input: InvoiceAmountsInput = {
        items: Array.from({ length: 1 + random(6) }, () =>
          line(1 + random(9), random(5_000_000), {
            taxes: random(3) === 0 ? pool.slice(0, random(4)) : null,
            discount: random(3) === 0 ? { type: random(2) ? "PERCENT" : "AMOUNT", value: random(10_001) } : null,
          }),
        ),
        taxes: pool.slice(0, random(4)),
        taxInclusive,
        discount: random(2) ? { type: random(2) ? "PERCENT" : "AMOUNT", value: random(10_001) } : null,
      };
      const result = calculateInvoice(input);
      expect(result.subtotal).toBe(result.lines.reduce((sum, amount) => sum + amount, 0));
      expect(result.tax).toBe(result.taxes.reduce((sum, tax) => sum + tax.amount, 0));
      expect(result.total).toBe(result.subtotal - result.discount + (taxInclusive ? 0 : result.tax));
      for (const value of [result.subtotal, result.discount, result.tax, result.total, ...result.taxes.flatMap((tax) => [tax.base, tax.amount])]) {
        expect(Number.isSafeInteger(value) && value >= 0).toBe(true);
      }
    }
  });
});

describe("allocate", () => {
  it("splits exactly, giving the leftover to the largest remainders", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(10, [0, 0])).toEqual([0, 0]);
    expect(allocate(7, [999_999_999_999_999, 1])).toEqual([7, 0]);
  });
});

describe("formatRate", () => {
  it("prints basis points as a percentage", () => {
    expect([1_100, 50, 1_125, 0].map(formatRate)).toEqual(["11%", "0.5%", "11.25%", "0%"]);
  });
});
