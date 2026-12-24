import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db, type Db } from "@/lib/db";
import type { InvoiceActor } from "@/lib/invoices/service";

import type { CsvTable } from "./csv";
import { suggestMapping, type FieldDefinition, type Mapping } from "./fields";
import type { ImportReport } from "./report";
import { readImportUpload, type ImportOptions } from "./request";
import { suggestDateFormat, suggestNumberFormat, type DateFormat, type NumberFormat } from "./values";

/** What the person sees before choosing columns. */
export type ImportPreview<Field extends string = string> = {
  headers: string[];
  rowCount: number;
  sample: string[][];
  mapping: Mapping<Field>;
  numbers: NumberFormat;
  dates: DateFormat;
};

const SAMPLE_ROWS = 5;

const previewOf = <Field extends string>(fields: Record<Field, FieldDefinition>, { headers, rows }: CsvTable): ImportPreview<Field> => {
  const mapping = suggestMapping(fields, headers);
  const samples = (...names: string[]) =>
    names.flatMap((name) => {
      const column = mapping[name as Field];
      return column === undefined ? [] : rows.map(({ cells }) => cells[column] ?? "").filter((cell) => cell !== "");
    });
  return {
    headers,
    rowCount: rows.length,
    sample: rows.slice(0, SAMPLE_ROWS).map(({ cells }) => headers.map((_, column) => (cells[column] ?? "").slice(0, 200))),
    mapping,
    numbers: suggestNumberFormat(samples("price", "total")),
    dates: suggestDateFormat(samples("issuedOn", "dueOn", "paidOn")),
  };
};

type ImportKind<Field extends string> = {
  fields: Record<Field, FieldDefinition>;
  check: (db: Db, actor: InvoiceActor, table: CsvTable, options: ImportOptions) => Promise<ImportReport>;
  run: (db: Db, actor: InvoiceActor, table: CsvTable, options: ImportOptions, fileHash: string) => Promise<ImportReport>;
};

/** One route per kind of import: a form with the file, the mode and, after the preview, the options. */
export const importRoute = <Field extends string>({ fields, check, run }: ImportKind<Field>) =>
  workspaceRoute({ permission: "write", bucket: "import", maxRequests: 30 }, async ({ request, actor }) => {
    const { mode, table, options, fileHash } = await readImportUpload(request);
    if (mode === "preview" || !options) return NextResponse.json({ data: previewOf(fields, table) });
    return NextResponse.json({ data: mode === "check" ? await check(db, actor, table, options) : await run(db, actor, table, options, fileHash) });
  });
