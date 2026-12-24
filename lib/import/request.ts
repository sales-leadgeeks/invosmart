import { createHash } from "node:crypto";

import { z } from "zod";

import { DomainError } from "@/lib/errors";

import { MAX_IMPORT_BYTES, parseCsv, type CsvTable } from "./csv";
import type { FieldDefinition, Mapping } from "./fields";
import { DATE_FORMATS, NUMBER_FORMATS } from "./values";

export const ImportOptionsSchema = z
  .object({
    /** The header row the mapping was made for; another file is refused. */
    headers: z.array(z.string()).max(100),
    mapping: z.record(z.string(), z.number().int().nonnegative()),
    numbers: z.enum(NUMBER_FORMATS).default("comma"),
    dates: z.enum(DATE_FORMATS).default("dmy"),
    taxInclusive: z.boolean().default(false),
  })
  .strict();

export type ImportOptions = z.output<typeof ImportOptionsSchema>;

/** "preview" reads the header, "check" plans the import, "import" carries it out. */
export type ImportMode = "preview" | "check" | "import";

export type ImportUpload = { mode: ImportMode; table: CsvTable; options: ImportOptions | null; fileHash: string };

const tooLarge = () => new DomainError("IMPORT_FILE_TOO_LARGE", "The file is larger than 2 MB", 413, "file");

/** Reads the form of an import request. The file is parsed in memory and never stored. */
export const readImportUpload = async (request: Request): Promise<ImportUpload> => {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_IMPORT_BYTES + 100_000) throw tooLarge();
  const form = await request.formData().catch(() => {
    throw new DomainError("INVALID_REQUEST", "Expected a form with a file");
  });
  const file = form.get("file");
  const mode = z.enum(["preview", "check", "import"]).parse(form.get("mode"));
  if (!(file instanceof File) || file.size === 0) throw new DomainError("IMPORT_EMPTY", "The file is empty", 400, "file");
  if (file.size > MAX_IMPORT_BYTES) throw tooLarge();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const table = parseCsv(bytes);
  return { mode, table, options: mode === "preview" ? null : readOptions(form.get("options"), table), fileHash: createHash("sha256").update(bytes).digest("hex") };
};

const readOptions = (value: unknown, table: CsvTable): ImportOptions => {
  let json: unknown;
  try {
    json = JSON.parse(String(value));
  } catch {
    throw new DomainError("INVALID_JSON", "The options must be valid JSON");
  }
  const options = ImportOptionsSchema.parse(json);
  if (JSON.stringify(options.headers) !== JSON.stringify(table.headers)) {
    throw new DomainError("IMPORT_FILE_CHANGED", "The columns of the file changed since they were chosen", 409, "file");
  }
  return options;
};

/** Checks the chosen columns before any row is read. */
export const readMapping = <Field extends string>(
  fields: Record<Field, FieldDefinition>,
  { mapping, headers }: Pick<ImportOptions, "mapping" | "headers">,
): Mapping<Field> => {
  const chosen = Object.entries(mapping);
  const columns = chosen.map(([, column]) => column);
  if (chosen.some(([field, column]) => !(field in fields) || column >= headers.length) || new Set(columns).size !== columns.length) {
    throw new DomainError("IMPORT_BAD_MAPPING", "Each field needs its own existing column", 400, "mapping");
  }
  for (const [field, { required }] of Object.entries(fields) as Array<[Field, FieldDefinition]>) {
    if (required && mapping[field] === undefined) throw new DomainError("IMPORT_COLUMN_MISSING", `A column is needed for ${field}`, 400, field);
  }
  return mapping as Mapping<Field>;
};
