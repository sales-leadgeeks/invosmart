import { buffer } from "node:stream/consumers";
import { pipeline } from "node:stream/promises";
import { crc32, createDeflateRaw } from "node:zlib";

import { daysBetween } from "@/lib/dates";
import { currencyDecimals, toMoneyInput } from "@/lib/money";

import type { Cell, Row, Sheet } from "./table";

/**
 * Writes an .xlsx file: a ZIP package of a few XML parts (ECMA-376). Rows are
 * compressed as they arrive, so memory follows the size of the finished file
 * and not the number of rows.
 */

/** Index into cellXfs of STYLES. */
const STYLE = { header: 1, text: 2, wholeMoney: 3, decimalMoney: 4, date: 5, rate: 6 } as const;

const NAMESPACE = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

// Built-in formats: 3 is #,##0, 4 is #,##0.00, 10 is 0.00%, 49 is text.
const STYLES = `${XML}<styleSheet xmlns="${NAMESPACE}">
<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>${[49, 3, 4, 164, 10]
  .map((format) => `<xf numFmtId="${format}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`)
  .join("")}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Characters XML 1.0 cannot carry, and "_x0041_", which Excel would read as an escape. */
const escapeXml = (text: string): string =>
  text
    .toWellFormed()
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/_(?=x[0-9A-Fa-f]{4}_)/g, "_x005F_")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const EXCEL_EPOCH = "1899-12-30";

/** Text is an inline string, which spreadsheet apps never evaluate. */
const textCell = (text: string, style: number) => `<c s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
const numberCell = (value: string | number, style: number) => `<c s="${style}"><v>${value}</v></c>`;

const xlsxCell = (cell: Cell): string => {
  if (cell === null || cell === "") return "<c/>";
  if (typeof cell === "string") return textCell(cell, STYLE.text);
  if (typeof cell === "number") return numberCell(cell, 0);
  switch (cell.kind) {
    case "money":
      return numberCell(toMoneyInput(cell.minor, cell.currency), currencyDecimals(cell.currency) === 0 ? STYLE.wholeMoney : STYLE.decimalMoney);
    case "date":
      return numberCell(daysBetween(EXCEL_EPOCH, cell.date), STYLE.date);
    case "rate":
      return numberCell(cell.bps / 10_000, STYLE.rate);
  }
};

const xlsxRow = (row: Row) => `<row>${row.map(xlsxCell).join("")}</row>`;

async function* sheetXml({ columns, rows }: Sheet) {
  const widths = columns.map(({ width = 16 }, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("");
  yield `${XML}<worksheet xmlns="${NAMESPACE}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths}</cols><sheetData>`;
  yield `<row>${columns.map(({ header }) => textCell(header, STYLE.header)).join("")}</row>`;
  for await (const row of rows) yield xlsxRow(row);
  yield "</sheetData></worksheet>";
}

/** Excel allows 31 characters and none of []:*?/\ in a sheet name. */
const sheetName = (name: string) => escapeXml(name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31));

const workbookXml = (sheets: Sheet[]) =>
  `${XML}<workbook xmlns="${NAMESPACE}" xmlns:r="${RELATIONSHIPS}"><sheets>${sheets
    .map(({ name }, index) => `<sheet name="${sheetName(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`)
    .join("")}</sheets></workbook>`;

const relationshipsXml = (targets: Array<[type: string, target: string]>) =>
  `${XML}<Relationships xmlns="${PACKAGE}/relationships">${targets
    .map(([type, target], index) => `<Relationship Id="rId${index + 1}" Type="${RELATIONSHIPS}/${type}" Target="${target}"/>`)
    .join("")}</Relationships>`;

const contentTypesXml = (sheets: Sheet[]) => {
  const type = (part: string, name: string) =>
    `<Override PartName="/xl/${part}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${name}+xml"/>`;
  return `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${type("workbook.xml", "sheet.main")}${type("styles.xml", "styles")}${sheets
    .map((_, index) => type(`worksheets/sheet${index + 1}.xml`, "worksheet"))
    .join("")}</Types>`;
};

type ZipEntry = { name: string; crc: number; size: number; compressed: Buffer };

const compress = async (name: string, content: string | AsyncIterable<string>): Promise<ZipEntry> => {
  let crc = 0;
  let size = 0;
  const compressed = await pipeline(
    async function* () {
      for await (const text of typeof content === "string" ? [content] : content) {
        const bytes = Buffer.from(text);
        crc = crc32(bytes, crc);
        size += bytes.length;
        yield bytes;
      }
    },
    createDeflateRaw(),
    (stream) => buffer(stream),
  );
  return { name, crc, size, compressed };
};

/** 1 January 1980: without a real time, the same data always gives the same file. */
const ZIP_DATE = 0x0021;
const ZIP_VERSION = 20;
const DEFLATE = 8;

/** The fields that a local header and a central directory entry have in common. */
const zipHeader = ({ name, crc, size, compressed }: ZipEntry): Buffer => {
  const header = Buffer.alloc(26);
  header.writeUInt16LE(ZIP_VERSION, 0);
  header.writeUInt16LE(DEFLATE, 4);
  header.writeUInt16LE(ZIP_DATE, 8);
  header.writeUInt32LE(crc, 10);
  header.writeUInt32LE(compressed.length, 14);
  header.writeUInt32LE(size, 18);
  header.writeUInt16LE(Buffer.byteLength(name), 22);
  return header;
};

const signature = (type: number) => Buffer.from([0x50, 0x4b, type, type + 1]);

const zip = (entries: ZipEntry[]): Buffer => {
  const files: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const file = Buffer.concat([signature(3), zipHeader(entry), Buffer.from(entry.name), entry.compressed]);
    const position = Buffer.alloc(14);
    position.writeUInt32LE(offset, 10);
    directory.push(signature(1), Buffer.from([ZIP_VERSION, 0]), zipHeader(entry), position, Buffer.from(entry.name));
    files.push(file);
    offset += file.length;
  }
  const directorySize = directory.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(entries.length, 4);
  end.writeUInt16LE(entries.length, 6);
  end.writeUInt32LE(directorySize, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...files, ...directory, signature(5), end]);
};

export const toXlsx = async (sheets: Sheet[]): Promise<Buffer> => {
  const parts: ZipEntry[] = [
    await compress("[Content_Types].xml", contentTypesXml(sheets)),
    await compress("_rels/.rels", relationshipsXml([["officeDocument", "xl/workbook.xml"]])),
    await compress("xl/workbook.xml", workbookXml(sheets)),
    await compress(
      "xl/_rels/workbook.xml.rels",
      relationshipsXml([...sheets.map((_, index): [string, string] => ["worksheet", `worksheets/sheet${index + 1}.xml`]), ["styles", "styles.xml"]]),
    ),
    await compress("xl/styles.xml", STYLES),
  ];
  for (const [index, sheet] of sheets.entries()) parts.push(await compress(`xl/worksheets/sheet${index + 1}.xml`, sheetXml(sheet)));
  return zip(parts);
};
