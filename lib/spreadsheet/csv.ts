import { formatRate } from "@/lib/invoices/calculate";
import { toMoneyInput } from "@/lib/money";

import type { Cell, Sheet } from "./table";

/**
 * Leading characters that make spreadsheet apps evaluate a cell as a formula,
 * including after leading whitespace (spaces, NBSP and other Unicode spaces),
 * which Excel and LibreOffice skip when parsing a cell.
 */
const FORMULA_TRIGGER = /^[=+\-@\t\r]|^[\s\u00a0]+[=+\-@]/;

const quote = (text: string): string => (/[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);

/** Excel in Indonesian splits a line at ";" whatever the quotes say, so a formula may start after one, or after a line break. */
const INNER_FORMULA = /([;\r\n]["\s\u00a0]*)(?=[=+\-@])/g;

/**
 * A text cell per RFC 4180. Text that a spreadsheet would run as a formula gets
 * a leading single quote (OWASP CSV injection); "+62 811..." is prefixed too.
 */
export const escapeCsvText = (text: string): string => {
  const [lead = ""] = FORMULA_TRIGGER.exec(text) ?? [];
  return quote(`${lead && "'"}${lead}${text.slice(lead.length).replace(INNER_FORMULA, "$1'")}`);
};

/** Undoes the prefix of escapeCsvText, so an exported file can be imported again. */
export const unescapeCsvText = (text: string): string => (text.startsWith("'") && FORMULA_TRIGGER.test(text.slice(1)) ? text.slice(1) : text);

const csvCell = (cell: Cell): string => {
  if (cell === null) return "";
  if (typeof cell === "string") return escapeCsvText(cell);
  if (typeof cell === "number") return String(cell);
  switch (cell.kind) {
    case "money":
      return toMoneyInput(cell.minor, cell.currency);
    case "date":
      return cell.date;
    case "rate":
      return formatRate(cell.bps);
  }
};

/** Excel reads a file without a byte order mark in the computer's legacy encoding. */
const BYTE_ORDER_MARK = "\ufeff";

/** One table per sheet; with several, each follows its name and an empty line separates them. */
export const toCsv = async (sheets: Sheet[]): Promise<string> => {
  const tables: string[] = [];
  for (const { name, columns, rows } of sheets) {
    const lines = [...(sheets.length > 1 ? [escapeCsvText(name)] : []), columns.map(({ header }) => escapeCsvText(header)).join(",")];
    for await (const row of rows) lines.push(row.map(csvCell).join(","));
    tables.push(lines.join("\r\n"));
  }
  return `${BYTE_ORDER_MARK}${tables.join("\r\n\r\n")}\r\n`;
};
