import { NextResponse } from "next/server";

import { DomainError } from "@/lib/errors";

import { toCsv } from "./csv";
import type { Sheet } from "./table";
import { toXlsx } from "./xlsx";

export const SPREADSHEET_FORMATS = ["xlsx", "csv"] as const;
export type SpreadsheetFormat = (typeof SPREADSHEET_FORMATS)[number];

export const parseSpreadsheetFormat = (value: string | null, fallback: SpreadsheetFormat = "xlsx"): SpreadsheetFormat => {
  const format = (value || fallback).toLowerCase();
  if (format !== "csv" && format !== "xlsx") throw new DomainError("INVALID_FORMAT", "Invalid format. Supported formats: csv, xlsx");
  return format;
};

const CONTENT_TYPES: Record<SpreadsheetFormat, string> = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/** The finished file: a query that fails half-way gives an error, not a truncated download. */
export const spreadsheetResponse = async (format: SpreadsheetFormat, fileName: string, sheets: Sheet[]): Promise<NextResponse> => {
  const body = format === "csv" ? await toCsv(sheets) : new Uint8Array(await toXlsx(sheets));
  return new NextResponse(body, {
    headers: {
      "Content-Type": CONTENT_TYPES[format],
      "Content-Disposition": `attachment; filename="${fileName}.${format}"`,
      "Cache-Control": "private, no-store",
    },
  });
};
