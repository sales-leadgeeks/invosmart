import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MAX_IMPORT_ROWS, parseCsv } from "@/lib/import/csv";
import { CLIENT_FIELDS, INVOICE_FIELDS, suggestMapping } from "@/lib/import/fields";
import { multiply, parseAmount, parseDate, parseDecimal, parseRate, suggestDateFormat, suggestNumberFormat } from "@/lib/import/values";

const bytes = (text: string) => new TextEncoder().encode(text);
const cellsOf = (text: string) => parseCsv(bytes(text)).rows.map(({ cells }) => cells);
const codeOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return null;
};

describe("parseCsv", () => {
  it("reads quotes, doubled quotes, separators and line breaks inside quotes", () => {
    expect(cellsOf('a,b,c\r\n"x, y","say ""hi""","line 1\nline 2"\r\n')).toEqual([["x, y", 'say "hi"', "line 1\nline 2"]]);
    expect(cellsOf("a,b\n1,\n,2")).toEqual([["1", ""], ["", "2"]]);
  });

  it.each([
    ["commas", "a,b;c\n1,2;3", ["a", "b;c"]],
    ["semicolons", "a;b,c;d\n1;2;3", ["a", "b,c", "d"]],
    ["tabs", "a\tb\n1\t2", ["a", "b"]],
    ["quoted separators", '"a,x";b\n1;2', ["a,x", "b"]],
    ["Excel's separator line", "sep=;\r\na;b\r\n1;2", ["a", "b"]],
  ])("finds the separator: %s", (_, text, headers) => {
    expect(parseCsv(bytes(text)).headers).toEqual(headers);
  });

  it("reads the encodings Excel writes", () => {
    expect(parseCsv(bytes("\ufeffNama;Kota\nCafé;Zürich")).headers).toEqual(["Nama", "Kota"]);
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Nama\tKota\nCafé\tBandung", "utf16le")]);
    expect(parseCsv(utf16).rows[0].cells).toEqual(["Café", "Bandung"]);
    expect(parseCsv(Buffer.from("Nama;Kota\nCaf\u00e9;Solo", "latin1")).rows[0].cells).toEqual(["Café", "Solo"]);
  });

  it("numbers rows like a spreadsheet does and skips empty ones", () => {
    expect(parseCsv(bytes("a,b\r\n\r\n1,2\r\n,\r\n3,4")).rows).toEqual([{ row: 3, cells: ["1", "2"] }, { row: 5, cells: ["3", "4"] }]);
    expect(parseCsv(bytes("sep=,\na,b\n1,2")).rows[0].row).toBe(3);
  });

  it("gives back text that an export protected from running as a formula", () => {
    expect(cellsOf("a,b\n'+62 811,\"'=HYPERLINK(\"\"x\"\")\"\n'90s,=1+1")).toEqual([["+62 811", '=HYPERLINK("x")'], ["'90s", "=1+1"]]);
  });

  it("refuses what is not usable instead of importing part of it", () => {
    expect(codeOf(() => parseCsv(new Uint8Array([0x50, 0x4b, 3, 4, 0])))).toBe("IMPORT_NOT_CSV");
    expect(codeOf(() => parseCsv(bytes("a,b\n1,\u0000")))).toBe("IMPORT_NOT_CSV");
    expect(codeOf(() => parseCsv(bytes('a,b\n1,"never closed\n2,3')))).toBe("IMPORT_UNCLOSED_QUOTE");
    expect(codeOf(() => parseCsv(bytes("a,b\n\n")))).toBe("IMPORT_EMPTY");
    expect(parseCsv(bytes(`a\n${"1\n".repeat(MAX_IMPORT_ROWS)}`)).rows).toHaveLength(MAX_IMPORT_ROWS);
    expect(codeOf(() => parseCsv(bytes(`a\n${"1\n".repeat(MAX_IMPORT_ROWS + 1)}`)))).toBe("IMPORT_TOO_MANY_ROWS");
    // Rows after a long empty stretch are not dropped silently.
    expect(codeOf(() => parseCsv(bytes(`a\n1\n${"\n".repeat(MAX_IMPORT_ROWS * 2)}2\n`)))).toBe("IMPORT_TOO_MANY_ROWS");
  });
});

describe("numbers", () => {
  it.each([
    ["1.500.000,50", "comma", "USD", 150_000_050],
    ["1,500,000.50", "point", "USD", 150_000_050],
    ["1.500.000", "comma", "IDR", 1_500_000],
    ["1500000", "comma", "IDR", 1_500_000],
    ["1.500", "comma", "IDR", 1_500],
    ["1.500", "point", "USD", 150],
    ["Rp 1.500.000", "comma", "IDR", 1_500_000],
    ["Rp. 1.500.000,00", "comma", "IDR", 1_500_000],
    ["$1,250.00", "point", "USD", 125_000],
    ["1,250.00 USD", "point", "USD", 125_000],
    ["0", "comma", "IDR", 0],
  ] as const)("%s with a decimal %s is %s %i", (text, format, currency, minor) => {
    expect(parseAmount(text, currency, format)).toBe(minor);
  });

  it.each([
    ["1,500,000.50", "comma", "USD"],
    ["1.500.000,50", "point", "USD"],
    ["1.50", "comma", "USD"],
    ["10.505", "point", "USD"],
    ["1500,5", "comma", "IDR"],
    ["-5", "comma", "IDR"],
    ["(500)", "comma", "IDR"],
    ["12abc", "comma", "IDR"],
    ["1.23.456", "comma", "IDR"],
    ["", "comma", "IDR"],
    ["9999999999999999", "comma", "IDR"],
    ["$5.00", "point", "IDR"],
  ] as const)("refuses %s with a decimal %s for %s", (text, format, currency) => {
    expect(parseAmount(text, currency, format)).toBeNull();
  });

  it("reads tax rates and multiplies fractional quantities exactly", () => {
    expect([parseRate("11%", "comma"), parseRate("2,5", "comma"), parseRate("0.25", "point"), parseRate("101", "comma"), parseRate("2,555", "comma")]).toEqual([1_100, 250, 25, null, null]);
    expect(multiply(8_000, parseDecimal("1,5", "comma")!)).toBe(12_000);
    expect(multiply(1_005, parseDecimal("0.1", "point")!)).toBe(101);
  });
});

describe("dates", () => {
  it.each([
    ["31/01/2026", "dmy", "2026-01-31"],
    ["1-2-2026", "dmy", "2026-02-01"],
    ["1/2/2026", "mdy", "2026-01-02"],
    ["31.12.25", "dmy", "2025-12-31"],
    ["2026-01-31", "mdy", "2026-01-31"],
    ["2026/1/5 10:30", "dmy", "2026-01-05"],
    ["2026-01-31T17:00:00Z", "dmy", "2026-01-31"],
    ["31/02/2026", "dmy", null],
    ["12/31/2026", "dmy", null],
    ["2026", "dmy", null],
    ["01/02/026", "dmy", null],
    ["kemarin", "dmy", null],
  ] as const)("%s as %s is %s", (text, format, expected) => {
    expect(parseDate(text, format)).toBe(expected);
  });
});

describe("suggestions", () => {
  it("prefers the format that reads the values, and the Indonesian one when they do not tell", () => {
    expect(suggestNumberFormat(["1,250.00", "7.50"])).toBe("point");
    expect(suggestNumberFormat(["Rp 1.250.000", "500"])).toBe("comma");
    expect(suggestNumberFormat(["100", "200"])).toBe("comma");
    expect(suggestDateFormat(["01/31/2026"])).toBe("mdy");
    expect(suggestDateFormat(["01/02/2026"])).toBe("dmy");
  });

  it("maps known headers and leaves ambiguous ones to the person", () => {
    expect(suggestMapping(CLIENT_FIELDS, ["EMAIL ", "Nama Klien", "Foo"])).toEqual({ email: 0, name: 1 });
    expect(suggestMapping(INVOICE_FIELDS, ["Total", "Invoice Number", "Total"])).toEqual({ number: 1 });
  });

  it.each(["en", "id"])("maps every column of the example files (%s)", (locale) => {
    for (const [kind, fields] of [["clients", CLIENT_FIELDS], ["invoices", INVOICE_FIELDS]] as const) {
      const { headers } = parseCsv(readFileSync(`public/examples/${kind}-${locale}.csv`));
      expect(Object.values(suggestMapping(fields, headers)).sort((a, b) => a - b)).toEqual(headers.map((_, index) => index));
    }
  });
});
