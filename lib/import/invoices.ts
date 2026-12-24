import { AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import { endOfDay, toCalendarDate, toInstant, type CalendarDate } from "@/lib/dates";
import type { Db, DbTx } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import type { LineInput, TaxRef } from "@/lib/invoices/calculate";
import { documentColumns } from "@/lib/invoices/documents";
import { balanceDue, insertManualPayment } from "@/lib/invoices/ledger";
import { insertInvoice, type InvoiceActor } from "@/lib/invoices/service";
import { logger } from "@/lib/logger";
import { formatMoney, isSupportedCurrency, normalizeCurrencyCode } from "@/lib/money";
import { InvoiceFormSchema } from "@/lib/schemas";
import { getWorkspaceSettings, requireOrganization } from "@/lib/workspace-settings";
import { isUniqueConstraintError } from "@/lib/workspaces";

import { nameKey } from "./clients";
import type { CsvRow, CsvTable } from "./csv";
import { INVOICE_FIELDS, type InvoiceField, type Mapping } from "./fields";
import { buildReport, type ImportReport, type Problem, type ReportItem } from "./report";
import { readMapping, type ImportOptions } from "./request";
import { multiply, parseAmount, parseDate, parseDecimal, parseRate } from "./values";

const MAX_NUMBER_LENGTH = 60;

type ImportStatus = "DRAFT" | "SENT" | "PAID";

/** Accepted words, in lower case. "Overdue" is not a state of its own: it follows from the due date. */
const STATUS_WORDS: Record<ImportStatus, string[]> = {
  DRAFT: ["draft", "draf", "konsep"],
  SENT: ["sent", "unpaid", "open", "overdue", "terkirim", "belum lunas", "belum dibayar", "jatuh tempo", "lewat jatuh tempo", "terlambat"],
  PAID: ["paid", "lunas", "dibayar", "sudah dibayar"],
};

const parseStatus = (text: string): ImportStatus | null => {
  const word = nameKey(text);
  return (Object.keys(STATUS_WORDS) as ImportStatus[]).find((status) => STATUS_WORDS[status].includes(word)) ?? null;
};

type NewInvoice = {
  number: string;
  content: {
    client: string;
    clientId: string | null;
    items: LineInput[];
    taxes: TaxRef[];
    taxInclusive: boolean;
    currency: string;
    dueAt: string | null;
    notes: string | null;
  };
  status: ImportStatus;
  issuedAt: Date;
  paidAt: Date;
};

type PlannedInvoice = ReportItem & { create?: NewInvoice };

type Workspace = {
  timeZone: string;
  currency: string;
  today: CalendarDate;
  taxRates: TaxRef[];
  /** For a tax that has no name in the file or the workspace, and a line without a description. */
  defaultTaxName: string;
  defaultItemName: string;
  existingNumbers: Set<string>;
  clientByEmail: Map<string, string>;
  /** Several clients can have the same name. */
  clientsByName: Map<string, string[]>;
};

const loadWorkspace = async (db: Pick<DbTx, "organization" | "invoice" | "client">, organizationId: string, numbers: string[]): Promise<Workspace> => {
  const settings = await getWorkspaceSettings(db, organizationId);
  const existing = await db.invoice.findMany({ where: { organizationId, number: { in: numbers } }, select: { number: true } });
  const clients = await db.client.findMany({ where: { organizationId }, select: { id: true, name: true, email: true } });
  const clientsByName = new Map<string, string[]>();
  for (const { id, name } of clients) clientsByName.set(nameKey(name), [...(clientsByName.get(nameKey(name)) ?? []), id]);
  const indonesian = settings.documentLocale === "id";
  return {
    timeZone: settings.timeZone,
    currency: settings.defaultCurrency,
    today: toCalendarDate(new Date(), settings.timeZone),
    taxRates: settings.taxRates.map(({ name, rateBps }) => ({ name, rateBps })),
    defaultTaxName: indonesian ? "Pajak" : "Tax",
    defaultItemName: indonesian ? "Total invoice" : "Invoice total",
    existingNumbers: new Set(existing.map(({ number }) => number)),
    clientByEmail: new Map(clients.flatMap(({ id, email }) => (email ? [[email.toLowerCase(), id]] : []))),
    clientsByName,
  };
};

/** Reads the rows of one invoice and collects every problem, not only the first. */
class InvoiceReader {
  readonly problems: Problem[] = [];

  constructor(
    private readonly rows: CsvRow[],
    private readonly mapping: Mapping<InvoiceField>,
    private readonly options: ImportOptions,
    private readonly workspace: Workspace,
  ) {}

  fail(code: string, field?: InvoiceField, params?: Record<string, string>) {
    if (!this.problems.some((problem) => problem.code === code && problem.field === field)) this.problems.push({ code, field, params });
  }

  private cell(row: CsvRow, field: InvoiceField): string {
    const column = this.mapping[field];
    return column === undefined ? "" : (row.cells[column] ?? "");
  }

  /** A value of the whole invoice: rows after the first may repeat it or leave it empty. */
  shared(field: InvoiceField): string {
    const values = [...new Set(this.rows.map((row) => this.cell(row, field)).filter((value) => value !== ""))];
    if (values.length > 1) this.fail("ROWS_DISAGREE", field);
    return values[0] ?? "";
  }

  required(field: InvoiceField): string {
    const value = this.shared(field);
    if (!value) this.fail("REQUIRED", field);
    return value;
  }

  date(field: InvoiceField, value: string): CalendarDate | null {
    const date = value ? parseDate(value, this.options.dates) : null;
    if (value && !date) this.fail("INVALID_DATE", field, { value });
    return date;
  }

  currency(): string {
    const text = this.shared("currency");
    const currency = text ? normalizeCurrencyCode(text) : this.workspace.currency;
    if (!isSupportedCurrency(currency)) this.fail("UNSUPPORTED_CURRENCY", "currency", { value: text });
    return currency;
  }

  private amount(row: CsvRow, field: "price" | "total", currency: string): number {
    const text = this.cell(row, field);
    const amount = text ? parseAmount(text, currency, this.options.numbers) : null;
    if (!text) this.fail("REQUIRED", field);
    else if (amount === null) this.fail("INVALID_AMOUNT", field, { value: text });
    return amount ?? 0;
  }

  private lineTaxes(row: CsvRow): TaxRef[] {
    const text = this.cell(row, "taxRate");
    if (!text) return [];
    const rateBps = parseRate(text, this.options.numbers);
    if (rateBps === null) this.fail("INVALID_RATE", "taxRate", { value: text });
    if (!rateBps) return [];
    const name = this.cell(row, "taxName") || this.workspace.taxRates.find((tax) => tax.rateBps === rateBps)?.name || this.workspace.defaultTaxName;
    return [{ name: name.slice(0, 40), rateBps }];
  }

  private line(row: CsvRow, currency: string): LineInput {
    const taxes = this.lineTaxes(row);
    const name = this.cell(row, "item");
    // A file with only totals: one line per invoice.
    if (this.mapping.price === undefined) return { name: name || this.workspace.defaultItemName, qty: 1, price: this.amount(row, "total", currency), taxes };
    if (!name && this.mapping.item !== undefined) this.fail("REQUIRED", "item");
    const price = this.amount(row, "price", currency);
    const quantityText = this.cell(row, "quantity");
    const quantity = quantityText ? parseDecimal(quantityText, this.options.numbers) : { digits: BigInt(1), scale: 0 };
    if (!quantity || quantity.digits === BigInt(0)) this.fail("INVALID_QUANTITY", "quantity", { value: quantityText });
    const label = name || this.workspace.defaultItemName;
    if (!quantity || quantity.scale === 0) return { name: label, qty: Number(quantity?.digits ?? 1), price, taxes };
    // Invoices count whole units: 1.5 hours becomes one line with the amount.
    return { name: `${label} (${quantityText} × ${formatMoney(price, currency)})`, qty: 1, price: multiply(price, quantity), taxes };
  }

  lines(currency: string): Pick<NewInvoice["content"], "items" | "taxes"> {
    if (this.mapping.price === undefined && this.rows.length > 1) this.fail("NUMBER_REPEATED", "number");
    const lines = this.rows.map((row) => this.line(row, currency));
    const taxes = lines[0].taxes ?? [];
    const uniform = lines.every((line) => JSON.stringify(line.taxes) === JSON.stringify(taxes));
    return uniform ? { items: lines.map(({ name, qty, price }) => ({ name, qty, price })), taxes } : { items: lines, taxes: [] };
  }

  /** The total the file states, when prices are read from another column. */
  statedTotal(currency: string): number | null {
    if (this.mapping.total === undefined || this.mapping.price === undefined) return null;
    const text = this.shared("total");
    if (!text) return null;
    const total = parseAmount(text, currency, this.options.numbers);
    if (total === null) this.fail("INVALID_AMOUNT", "total", { value: text });
    return total;
  }
}

/** The saved client an invoice belongs to: by email, else by a name that only one client has. */
const findClient = ({ clientByEmail, clientsByName }: Workspace, name: string, email: string): { clientId: string | null; warning?: Problem } => {
  const byEmail = clientByEmail.get(email.toLowerCase());
  if (byEmail) return { clientId: byEmail };
  const byName = clientsByName.get(nameKey(name)) ?? [];
  if (byName.length === 1) return { clientId: byName[0] };
  return { clientId: null, warning: { code: byName.length === 0 ? "CLIENT_UNKNOWN" : "CLIENT_AMBIGUOUS" } };
};

const planInvoice = (number: string, rows: CsvRow[], mapping: Mapping<InvoiceField>, options: ImportOptions, workspace: Workspace): PlannedInvoice => {
  const { timeZone, today } = workspace;
  const reader = new InvoiceReader(rows, mapping, options, workspace);
  const item = { rows: rows.map(({ row }) => row), label: number || String(rows[0].cells.find((cell) => cell !== "") ?? ""), warnings: [] };
  if (number && workspace.existingNumbers.has(number)) return { ...item, outcome: "exists", problems: [{ code: "NUMBER_EXISTS", field: "number" }] };
  if (number.length > MAX_NUMBER_LENGTH) reader.fail("TOO_LONG", "number");
  if (!number) reader.fail("REQUIRED", "number");

  const client = reader.required("client");
  const issuedOn = reader.date("issuedOn", reader.required("issuedOn"));
  const dueOn = reader.date("dueOn", reader.shared("dueOn"));
  const paidOn = reader.date("paidOn", reader.shared("paidOn")) ?? issuedOn;
  if (issuedOn && dueOn && dueOn < issuedOn) reader.fail("DUE_BEFORE_ISSUE", "dueOn");
  const statusText = reader.shared("status");
  const status = statusText ? parseStatus(statusText) : "DRAFT";
  if (!status) reader.fail("INVALID_STATUS", "status", { value: statusText });
  if (status === "PAID" && paidOn && paidOn > today) reader.fail("PAID_IN_FUTURE", "paidOn");

  const currency = reader.currency();
  const { clientId, warning } = findClient(workspace, client, reader.shared("clientEmail"));
  const content = {
    client,
    clientId,
    ...reader.lines(currency),
    // A file with only totals states what the client pays, so the tax is inside.
    taxInclusive: options.taxInclusive || mapping.price === undefined,
    currency,
    dueAt: dueOn ? endOfDay(dueOn, timeZone).toISOString() : null,
    notes: reader.shared("notes") || null,
  };
  const statedTotal = reader.statedTotal(currency);
  const failed = (): PlannedInvoice => ({ ...item, outcome: "invalid", problems: reader.problems });
  if (reader.problems.length > 0 || !issuedOn || !paidOn || !status) return failed();

  // The limits of the invoice form also hold for a file.
  const valid = InvoiceFormSchema.safeParse(content);
  if (!valid.success) {
    for (const { path, code } of valid.error.issues) {
      const field = path[0] === "items" ? (path[2] === "price" ? "price" : path[2] === "qty" ? "quantity" : "item") : path[0] === "notes" ? "notes" : "client";
      reader.fail(code === "too_big" ? (path.length === 1 && path[0] === "items" ? "TOO_MANY_LINES" : "TOO_LONG") : "INVALID", field);
    }
    return failed();
  }
  let total: number;
  try {
    ({ total } = documentColumns(content, { taxes: [], taxInclusive: false }));
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    reader.fail(error.code);
    return failed();
  }
  if (statedTotal !== null && statedTotal !== total) {
    reader.fail("TOTAL_DIFFERS", "total", { stated: formatMoney(statedTotal, currency), computed: formatMoney(total, currency) });
  }
  if (status === "PAID" && total === 0) reader.fail("PAID_WITHOUT_AMOUNT", "status");
  if (reader.problems.length > 0) return failed();

  return {
    ...item,
    outcome: "new",
    problems: [],
    warnings: warning ? [warning] : [],
    invoice: { client, status, total, currency },
    create: { number, content, status, issuedAt: toInstant(issuedOn, timeZone), paidAt: toInstant(paidOn, timeZone) },
  };
};

const planInvoices = async (db: Db, organizationId: string, table: CsvTable, options: ImportOptions): Promise<PlannedInvoice[]> => {
  const mapping = readMapping(INVOICE_FIELDS, options);
  if (mapping.price === undefined && mapping.total === undefined) throw new DomainError("IMPORT_COLUMN_MISSING", "A column is needed for price or total", 400, "price");
  const groups = new Map<string, CsvRow[]>();
  for (const row of table.rows) {
    const number = row.cells[mapping.number!] ?? "";
    // Rows without a number cannot belong together; each is reported on its own.
    const key = number || `\u0000${row.row}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const workspace = await loadWorkspace(db, organizationId, [...groups.keys()].filter((key) => !key.startsWith("\u0000")));
  return [...groups].map(([key, rows]) => planInvoice(key.startsWith("\u0000") ? "" : key, rows, mapping, options, workspace));
};

export const checkInvoiceImport = async (db: Db, actor: InvoiceActor, table: CsvTable, options: ImportOptions): Promise<ImportReport> =>
  buildReport(await planInvoices(db, requireOrganization(actor), table, options));

/** The invoice and, for a paid one, its payment: both or neither. */
const createPlanned = (db: Db, actor: InvoiceActor, { number, content, status, issuedAt, paidAt }: NewInvoice) =>
  db.$transaction(async (tx) => {
    const invoice = await insertInvoice(tx, actor, { ...content, number, issuedAt, status: status === "DRAFT" ? "DRAFT" : "SENT" });
    if (status === "PAID") await insertManualPayment(tx, actor, invoice, { amount: balanceDue(invoice), paidAt, method: "other" }, new Date());
  });

/** Leaves room for the answer within the limit of a serverless request. */
const TIME_BUDGET_MS = 25_000;

/**
 * Creates the new invoices one by one. The number is unique in the workspace,
 * so a repeated request, a second click or a retry after a failure only adds
 * what is still missing.
 */
export const importInvoices = async (
  db: Db,
  actor: InvoiceActor,
  table: CsvTable,
  options: ImportOptions,
  fileHash: string,
  timeBudget = TIME_BUDGET_MS,
): Promise<ImportReport> => {
  const organizationId = requireOrganization(actor);
  const importer = { ...actor, source: "import" };
  const startedAt = Date.now();
  const plan = await planInvoices(db, organizationId, table, options);
  let created = 0;
  let remaining = 0;
  let interrupted = false;
  for (const item of plan) {
    if (!item.create) continue;
    if (interrupted || Date.now() - startedAt > timeBudget) {
      remaining += 1;
      continue;
    }
    try {
      await createPlanned(db, importer, item.create);
      created += 1;
    } catch (error) {
      if (isUniqueConstraintError(error)) Object.assign(item, { outcome: "exists", problems: [{ code: "NUMBER_EXISTS", field: "number" }] });
      else if (error instanceof DomainError) Object.assign(item, { outcome: "invalid", problems: [{ code: error.code }] });
      else {
        logger.error("Invoice import stopped", { error });
        interrupted = true;
        remaining += 1;
      }
    }
  }
  const report = { ...buildReport(plan), created, remaining, interrupted };
  void logAuditEvent({
    tenantId: organizationId,
    userId: actor.userId,
    action: "INVOICE_IMPORT",
    entity: AuditEntity.INVOICE,
    details: { fileHash, rows: table.rows.length, created, remaining, interrupted, exists: report.counts.exists, invalid: report.counts.invalid },
    ipAddress: actor.ipAddress,
  });
  return report;
};
