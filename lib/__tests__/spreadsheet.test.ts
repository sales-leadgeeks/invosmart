import { describe, expect, it } from "vitest";

import { escapeCsvText, toCsv, unescapeCsvText } from "@/lib/spreadsheet/csv";
import { dateCell, money, rate, type Sheet } from "@/lib/spreadsheet/table";
import { toXlsx } from "@/lib/spreadsheet/xlsx";

import { excelDate, readXlsx } from "../../test/helpers/xlsx";

const HYPERLINK = '=HYPERLINK("http://evil.example","x")';

const invoices = (rows: Sheet["rows"]): Sheet => ({
  name: "Invoices",
  columns: ["Number", "Client", "Issued", "Total", "Rate", "Count"].map((header) => ({ header })),
  rows,
});

describe("escapeCsvText", () => {
  it("quotes separators, quotes and line breaks per RFC 4180", () => {
    expect(escapeCsvText("INV-001")).toBe("INV-001");
    expect(escapeCsvText("")).toBe("");
    expect(escapeCsvText("Acme, Inc.")).toBe('"Acme, Inc."');
    expect(escapeCsvText('Company "Special" Ltd')).toBe('"Company ""Special"" Ltd"');
    expect(escapeCsvText("Line 1\r\nLine 2")).toBe('"Line 1\r\nLine 2"');
  });

  it("prefixes text that a spreadsheet would run as a formula, also behind whitespace", () => {
    expect(escapeCsvText("=1+1")).toBe("'=1+1");
    expect(escapeCsvText("+62 811 0000 0001")).toBe("'+62 811 0000 0001");
    expect(escapeCsvText("-Diskon")).toBe("'-Diskon");
    expect(escapeCsvText("@SUM(A1:A9)")).toBe("'@SUM(A1:A9)");
    expect(escapeCsvText("\tTab Co")).toBe("'\tTab Co");
    expect(escapeCsvText("\r=cmd")).toBe("\"'\r=cmd\"");
    expect(escapeCsvText(" =1+1")).toBe("' =1+1");
    expect(escapeCsvText("\u00a0@SUM(A1:A9)")).toBe("'\u00a0@SUM(A1:A9)");
    expect(escapeCsvText(HYPERLINK)).toBe('"\'=HYPERLINK(""http://evil.example"",""x"")"');
  });

  it("leaves harmless text alone", () => {
    for (const text of ["PT Maju = Jaya", "a@b.co", " PT Maju", "\u00a0Acme = Jaya"]) expect(escapeCsvText(text)).toBe(text);
  });

  it("also covers a formula after a semicolon, where Excel in Indonesian starts a new cell", () => {
    expect(escapeCsvText("foo;=1+1;x")).toBe("foo;'=1+1;x");
    expect(escapeCsvText('a; "@SUM(1)')).toBe('"a; ""\'@SUM(1)"');
    expect(escapeCsvText("line\n-2+3")).toBe("\"line\n'-2+3\"");
    for (const text of ["a; b", "9;30", "Rp 1.000; lunas"]) expect(escapeCsvText(text)).toBe(text);
  });

  it("is undone by unescapeCsvText, which keeps an ordinary leading quote", () => {
    for (const text of ["=1+1", "+62 811", " -x"]) expect(unescapeCsvText(`'${text}`)).toBe(text);
    expect(unescapeCsvText("'s-Hertogenbosch")).toBe("'s-Hertogenbosch");
    expect(unescapeCsvText("'90s Studio")).toBe("'90s Studio");
  });
});

describe("toCsv", () => {
  it("writes amounts in major units, dates as ISO and a byte order mark", async () => {
    const csv = await toCsv([invoices([["INV-1", "Café Ibu, Tbk.", dateCell("2026-08-01"), money(-250_050, "USD"), rate(1_100), 3], ["INV-2", HYPERLINK, dateCell(null), money(1_500_000, "IDR"), null, 0]])]);
    expect(csv).toBe(
      '\ufeffNumber,Client,Issued,Total,Rate,Count\r\nINV-1,"Café Ibu, Tbk.",2026-08-01,-2500.50,11%,3\r\nINV-2,"\'=HYPERLINK(""http://evil.example"",""x"")",,1500000,,0\r\n',
    );
  });

  it("separates several tables by their name", async () => {
    const table = (name: string): Sheet => ({ name, columns: [{ header: "A" }], rows: [["1"]] });
    expect(await toCsv([table("One"), table("Two")])).toBe("\ufeffOne\r\nA\r\n1\r\n\r\nTwo\r\nA\r\n1\r\n");
  });
});

describe("toXlsx", () => {
  it("writes real numbers and dates with the format of their currency", async () => {
    const file = await toXlsx([
      invoices([
        ["INV-1", "Acme", dateCell("2026-08-01"), money(1_500_000, "IDR"), rate(1_100), 3],
        ["INV-2", "Acme", dateCell("2024-02-29"), money(-1_050, "USD"), rate(50), 0],
        ["INV-3", "Acme", dateCell(null), money(999_999_999_999_999, "JPY"), null, null],
      ]),
    ]);
    expect(Buffer.from(file.subarray(0, 4)).toString("latin1")).toBe("PK\u0003\u0004");
    const [{ name, rows }] = readXlsx(file);
    expect(name).toBe("Invoices");
    expect(rows[0].map(({ value }) => value)).toEqual(["Number", "Client", "Issued", "Total", "Rate", "Count"]);
    expect(rows[1].slice(3)).toEqual([
      { type: "number", value: 1_500_000, format: "#,##0" },
      { type: "number", value: 0.11, format: "0.00%" },
      { type: "number", value: 3, format: "General" },
    ]);
    expect(rows[1][2]).toMatchObject({ type: "number", format: "yyyy\\-mm\\-dd" });
    expect([rows[1][2], rows[2][2]].map(({ value }) => excelDate(Number(value)))).toEqual(["2026-08-01", "2024-02-29"]);
    expect(rows[2][3]).toEqual({ type: "number", value: -10.5, format: "#,##0.00" });
    expect(rows[2][5]).toMatchObject({ type: "number", value: 0 });
    expect(rows[3].map(({ type }) => type)).toEqual(["text", "text", "empty", "number", "empty", "empty"]);
    expect(rows[3][3].value).toBe(999_999_999_999_999);
  });

  it("stores formula-like, foreign and awkward text as text, unchanged", async () => {
    const texts = [HYPERLINK, "+62 811 0000 0001", "-5", "@SUM(A1)", "\tTab", "0012", "PT Café 日本 🧾", '<b>&"x"</b>', "  spaces  ", "_x0041_"];
    const [{ rows }] = readXlsx(await toXlsx([{ name: "T", columns: [{ header: "Text" }], rows: texts.map((text) => [text]) }]));
    expect(rows.slice(1).map(([cell]) => cell)).toEqual(texts.map((value) => ({ type: "text", value, format: "@" })));
  });

  it("drops characters XML cannot carry instead of writing a broken file", async () => {
    const [{ rows }] = readXlsx(await toXlsx([{ name: "T", columns: [{ header: "Text" }], rows: [["a\u0000b\u001f\ud800c"]] }]));
    expect(rows[1][0].value).toBe("ab\ufffdc");
  });

  it("keeps sheet names within Excel's rules and accepts rows as they arrive", async () => {
    async function* rows() {
      for (let index = 0; index < 20_000; index += 1) yield [`Row ${index}`, money(index, "IDR")];
    }
    const file = await toXlsx([
      { name: "Tax: input/output [IDR] of the whole year", columns: [{ header: "A" }, { header: "B" }], rows: rows() },
      { name: "Second", columns: [{ header: "A" }], rows: [] },
    ]);
    const [first, second] = readXlsx(file);
    expect(first.name).toBe("Tax  input output  IDR  of the ");
    expect(first.rows).toHaveLength(20_001);
    expect(first.rows[20_000][1].value).toBe(19_999);
    expect(second.rows).toHaveLength(1);
    expect(file.length).toBeLessThan(400_000);
  });

  it("gives an error when a row cannot be read, not a truncated file", async () => {
    async function* rows() {
      yield ["ok"];
      throw new Error("connection lost");
    }
    await expect(toXlsx([{ name: "T", columns: [{ header: "A" }], rows: rows() }])).rejects.toThrow("connection lost");
  });
});
