import { describe, expect, it } from "vitest";

import {
  currencyDecimals,
  fitsCurrency,
  formatMoney,
  getCurrencySymbol,
  parseMoneyInput,
  sumByCurrency,
  toMajorUnits,
  toMinorUnits,
  toMoneyInput,
} from "@/lib/money";

const plain = (value: string) => value.replace(/\u00a0/g, " ");

describe("formatMoney", () => {
  it.each([
    ["IDR", 1_234_567, "Rp 1.234.567"],
    ["JPY", 1_234_567, "¥1,234,567"],
    ["USD", 1_050, "$10.50"],
    ["SGD", 123_456, "S$1,234.56"],
    ["AUD", 5, "A$0.05"],
    ["EUR", 123_456, "1.234,56 €"],
    ["GBP", 100, "£1.00"],
    ["MYR", 1_050, "RM 10.50"],
  ])("prints %s minor units with their own symbol and decimals", (currency, minor, expected) => {
    expect(plain(formatMoney(minor, currency))).toBe(expected);
  });

  it("defaults to rupiah and normalizes the code", () => {
    expect(plain(formatMoney(50_000))).toBe("Rp 50.000");
    expect(formatMoney(100, " usd ")).toBe("$1.00");
    expect(getCurrencySymbol("usd")).toBe("$");
  });

  it("never shows an unknown currency as rupiah", () => {
    expect(formatMoney(123_450, "chf")).toBe("CHF 1,234.50");
  });

  it("prints negative amounts", () => {
    expect(formatMoney(-1_050, "USD")).toBe("-$10.50");
  });
});

describe("major and minor units", () => {
  it("round-trips every cent value without drift", () => {
    for (let minor = 0; minor <= 20_000; minor += 1) {
      expect(toMinorUnits(toMajorUnits(minor, "USD"), "USD")).toBe(minor);
    }
    expect(toMinorUnits(toMajorUnits(999_999_999_999_999, "USD"), "USD")).toBe(999_999_999_999_999);
  });

  it("knows how many decimals a currency has", () => {
    expect(["IDR", "JPY", "USD", "CHF"].map(currencyDecimals)).toEqual([0, 0, 2, 2]);
    expect(fitsCurrency(10.5, "USD")).toBe(true);
    expect(fitsCurrency(0.29, "USD")).toBe(true);
    expect(fitsCurrency(4_350.57, "USD")).toBe(true);
    expect(fitsCurrency(10.505, "USD")).toBe(false);
    expect(fitsCurrency(10.5, "IDR")).toBe(false);
    expect(fitsCurrency(Number.POSITIVE_INFINITY, "USD")).toBe(false);
  });
});

describe("parseMoneyInput", () => {
  it.each([
    ["10.50", "USD", 1_050],
    ["10,5", "USD", 1_050],
    ["10", "USD", 1_000],
    ["$1,234.56", "USD", 123_456],
    ["1.234,56", "EUR", 123_456],
    ["1,234", "USD", 123_400],
    ["1.500.000", "IDR", 1_500_000],
    ["1,500,000", "IDR", 1_500_000],
    ["Rp 1.500.000", "IDR", 1_500_000],
    ["1.500.000,00", "IDR", 1_500_000],
    ["1500", "IDR", 1_500],
    ["0", "IDR", 0],
    ["0.05", "USD", 5],
  ])("reads %s %s as %i", (text, currency, expected) => {
    expect(parseMoneyInput(text, currency)).toBe(expected);
  });

  it.each([
    ["", "USD"],
    ["abc", "USD"],
    ["-5", "USD"],
    ["10.505", "IDR", 10_505],
    ["10.5051", "USD"],
    ["1500,5", "IDR"],
    ["1.50.000", "IDR"],
    ["1.2.3,4", "EUR"],
    ["1e5", "USD"],
    ["99999999999999999999", "IDR"],
  ])("handles %s %s", (text, currency, expected: number | null = null) => {
    expect(parseMoneyInput(text, currency)).toBe(expected);
  });

  it("reads back what toMoneyInput prints", () => {
    for (const [minor, currency] of [[1_050, "USD"], [123_456_789, "EUR"], [1_500_000, "IDR"], [7, "GBP"]] as const) {
      expect(parseMoneyInput(toMoneyInput(minor, currency), currency)).toBe(minor);
    }
  });
});

describe("sumByCurrency", () => {
  it("keeps currencies apart and lists rupiah first", () => {
    expect(
      sumByCurrency([
        { currency: "USD", amount: 1_000 },
        { currency: "idr", amount: 150_000 },
        { currency: "EUR", amount: 5 },
        { currency: "USD", amount: 50 },
      ]),
    ).toEqual([
      { currency: "IDR", amount: 150_000 },
      { currency: "EUR", amount: 5 },
      { currency: "USD", amount: 1_050 },
    ]);
    expect(sumByCurrency([])).toEqual([]);
  });
});
