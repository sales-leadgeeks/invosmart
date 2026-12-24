import type { z } from "zod";

import { AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import type { Db, DbTx } from "@/lib/db";
import type { InvoiceActor } from "@/lib/invoices/service";
import { ClientCreateSchema } from "@/lib/schemas";
import { getDocumentDefaults } from "@/lib/tax";
import { requireOrganization } from "@/lib/workspace-settings";

import type { CsvRow, CsvTable } from "./csv";
import { CLIENT_FIELDS, type ClientField, type Mapping } from "./fields";
import { buildReport, type ImportReport, type Outcome, type Problem, type ReportItem } from "./report";
import { readMapping, type ImportOptions } from "./request";

type ClientInput = z.output<typeof ClientCreateSchema>;
type PlannedClient = ReportItem & { input?: ClientInput };

/** Names are compared the way a person reads them. */
export const nameKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

const readRow = ({ cells }: CsvRow, mapping: Mapping<ClientField>, defaultCurrency: string) => {
  const cell = (field: ClientField) => (mapping[field] === undefined ? "" : (cells[mapping[field]] ?? ""));
  return ClientCreateSchema.safeParse({
    ...Object.fromEntries((Object.keys(CLIENT_FIELDS) as ClientField[]).map((field) => [field, cell(field)])),
    currency: cell("currency") || defaultCurrency,
  });
};

const problemOf = (issue: z.core.$ZodIssue): Problem => {
  const field = String(issue.path[0] ?? "");
  if (issue.code === "too_big") return { code: "TOO_LONG", field };
  if (field === "email") return { code: "INVALID_EMAIL", field };
  if (field === "currency") return { code: "UNSUPPORTED_CURRENCY", field };
  return { code: "REQUIRED", field };
};

/**
 * Decides for every row whether it becomes a client. A row with an email is the
 * client with that email; a row without one is the client with that name. That
 * makes a second import of the same file find everything it created.
 */
const planClients = async (db: Pick<DbTx, "client" | "organization">, organizationId: string, table: CsvTable, options: ImportOptions): Promise<PlannedClient[]> => {
  const mapping = readMapping(CLIENT_FIELDS, options);
  const { currency } = await getDocumentDefaults(db, organizationId);
  const existing = await db.client.findMany({ where: { organizationId }, select: { name: true, email: true } });
  const emails = new Set(existing.flatMap(({ email }) => (email ? [email.toLowerCase()] : [])));
  const names = new Set(existing.map(({ name }) => nameKey(name)));

  return table.rows.map((row): PlannedClient => {
    const parsed = readRow(row, mapping, currency);
    const label = row.cells[mapping.name!] || row.cells.find((cell) => cell !== "") || "";
    const item = { rows: [row.row], label: label.slice(0, 200), warnings: [] };
    if (!parsed.success) return { ...item, outcome: "invalid", problems: parsed.error.issues.map(problemOf) };
    const input = parsed.data;
    const known = input.email ? emails.has(input.email) : names.has(nameKey(input.name));
    if (input.email) emails.add(input.email);
    names.add(nameKey(input.name));
    const outcome: Outcome = known ? "exists" : "new";
    return { ...item, outcome, problems: known ? [{ code: input.email ? "EMAIL_EXISTS" : "NAME_EXISTS" }] : [], input };
  });
};

export const checkClientImport = async (db: Db, actor: InvoiceActor, table: CsvTable, options: ImportOptions): Promise<ImportReport> =>
  buildReport(await planClients(db, requireOrganization(actor), table, options));

/** Creates every new client in one step; rows with problems and existing clients are left out and reported. */
export const importClients = async (db: Db, actor: InvoiceActor, table: CsvTable, options: ImportOptions, fileHash: string): Promise<ImportReport> => {
  const organizationId = requireOrganization(actor);
  const { plan, created } = await db.$transaction(
    async (tx) => {
      // A double click must not create the clients without an email twice.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`client-import:${organizationId}`}, 0))`;
      const plan = await planClients(tx, organizationId, table, options);
      const { count } = await tx.client.createMany({
        data: plan.flatMap(({ outcome, input }) => (outcome === "new" && input ? [{ ...input, organizationId, userId: actor.userId }] : [])),
        // Someone else can add a client with the same email at this moment.
        skipDuplicates: true,
      });
      return { plan, created: count };
    },
    { timeout: 30_000 },
  );
  const report = { ...buildReport(plan), created };
  void logAuditEvent({
    tenantId: organizationId,
    userId: actor.userId,
    action: "CLIENT_IMPORT",
    entity: AuditEntity.CLIENT,
    details: { fileHash, rows: table.rows.length, created, exists: report.counts.exists, invalid: report.counts.invalid },
    ipAddress: actor.ipAddress,
  });
  return report;
};
