import { DomainError } from "@/lib/errors";
import { unescapeCsvText } from "@/lib/spreadsheet/csv";

export const MAX_IMPORT_BYTES = 2_000_000;
export const MAX_IMPORT_ROWS = 5_000;
const MAX_COLUMNS = 100;
/** Room for empty rows in between. */
const MAX_RECORDS = MAX_IMPORT_ROWS * 2;

/** `row` is the number a spreadsheet shows next to it. */
export type CsvRow = { row: number; cells: string[] };
export type CsvTable = { headers: string[]; rows: CsvRow[] };

const notCsv = () => new DomainError("IMPORT_NOT_CSV", "The file is not a CSV text file", 400, "file");

/** Excel saves CSV as UTF-8, UTF-16 or the legacy Windows encoding, depending on the menu item. */
export const decodeText = (bytes: Uint8Array): string => {
  const startsWith = (...prefix: number[]) => prefix.every((byte, index) => bytes[index] === byte);
  const encoding = startsWith(0xff, 0xfe) ? "utf-16le" : startsWith(0xfe, 0xff) ? "utf-16be" : null;
  if (encoding) return new TextDecoder(encoding).decode(bytes);
  // A ZIP header or a zero byte: an .xlsx or another binary file.
  if (startsWith(0x50, 0x4b, 0x03, 0x04) || bytes.includes(0)) throw notCsv();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
};

/** Records with quoted fields (RFC 4180); a line break is CRLF, LF or CR. */
const splitRecords = (text: string, delimiter: string, maxRecords: number): string[][] => {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  let quoteRow = 0;
  const endField = () => {
    record.push(field);
    field = "";
  };
  for (let index = 0; index < text.length && records.length < maxRecords; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else quoted = false;
    } else if (char === '"' && field.trim() === "") {
      field = "";
      quoted = true;
      quoteRow = records.length + 1;
    } else if (char === delimiter) endField();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      endField();
      records.push(record);
      record = [];
    } else field += char;
  }
  if (quoted) throw new DomainError("IMPORT_UNCLOSED_QUOTE", `The quote that starts in row ${quoteRow} is never closed`, 400, "file");
  if (field !== "" || record.length > 0) {
    endField();
    records.push(record);
  }
  return records;
};

const DELIMITERS = [",", ";", "\t"];

/** The separator that gives the header the most columns. */
const detectDelimiter = (text: string): string => {
  const columns = (delimiter: string) => {
    try {
      return splitRecords(text, delimiter, 1)[0]?.length ?? 0;
    } catch {
      return 0;
    }
  };
  return DELIMITERS.reduce((best, candidate) => (columns(candidate) > columns(best) ? candidate : best));
};

/** Excel writes "sep=;" as the first line when the separator is not the usual one. */
const SEPARATOR_LINE = /^sep=(.)(\r\n|\r|\n)/i;

/** The first row with content is the header; empty rows are skipped but keep their number. */
export const parseCsv = (bytes: Uint8Array): CsvTable => {
  const text = decodeText(bytes);
  const directive = SEPARATOR_LINE.exec(text);
  const body = directive ? text.slice(directive[0].length) : text;
  const delimiter = directive?.[1] ?? detectDelimiter(body);
  const records = splitRecords(body, delimiter, MAX_RECORDS);
  const [header, ...rows] = records
    .map((cells, index) => ({ row: index + 1 + (directive ? 1 : 0), cells: cells.map((cell) => unescapeCsvText(cell.trim())) }))
    .filter(({ cells }) => cells.some((cell) => cell !== ""));
  if (!header || rows.length === 0) throw new DomainError("IMPORT_EMPTY", "The file has no rows below the header", 400, "file");
  if (rows.length > MAX_IMPORT_ROWS || records.length === MAX_RECORDS) throw new DomainError("IMPORT_TOO_MANY_ROWS", `A file can have at most ${MAX_IMPORT_ROWS} rows`, 400, "file");
  if (header.cells.length > MAX_COLUMNS) throw notCsv();
  return { headers: header.cells, rows };
};
