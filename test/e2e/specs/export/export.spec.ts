// F7 Export: EXP-01..06 (plan .plans/e2e-scenarios.md, "F7 Export").
//
// Verified against the code:
// - GET /api/invoices/export?format=csv|xlsx[&status=<InvoiceStatus>|ALL]
//   (default csv). Any other format -> 400, an unknown status -> 400, no
//   session -> 401, no readable workspace -> 403. Rows are the active
//   workspace's invoices, newest first, no row limit.
// - CSV (lib/spreadsheet/csv.ts): byte order mark, translated header, CRLF
//   line breaks, RFC 4180 quoting; text cells starting with = + - @ TAB CR get
//   a leading single quote (CSV injection, EXP-05). Dates are the calendar date
//   in the workspace's time zone, Asia/Jakarta by default (EXP-06).
// - xlsx (lib/spreadsheet/xlsx.ts): an OOXML package; amounts and dates are
//   numeric cells, text is never evaluated (EXP-02).
import { excelDate, readXlsx } from "../../../helpers/xlsx";
import { expect, test, type Api } from "../../fixtures";
import type { InvoiceRecord } from "../../support/api-factories";
import { jakartaDate } from "../../support/dates";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));
const EXPORT = "/api/invoices/export";
const HEADER = ["Invoice Number", "Client Name", "Status", "Issued Date", "Due Date", "Total", "Currency"];

/** What the file calls a status; the browser and API default is English. */
const statusLabel = (status: string) => status.charAt(0) + status.slice(1).toLowerCase();

const tag = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Minimal RFC 4180 parser (quoted fields, doubled quotes, CRLF/LF records). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

type CsvRecord = Record<(typeof HEADER)[number], string>;

async function exportCsv(api: Api, query = "") {
  const response = await api.get(`${EXPORT}?format=csv${query}`);
  expect(response.status()).toBe(200);
  const file = await response.text();
  expect(file.startsWith("\ufeff"), "Excel needs the byte order mark").toBe(true);
  const text = file.slice(1);
  const [header, ...rows] = parseCsv(text);
  expect(header).toEqual(HEADER);
  const records = rows.map((cells) => Object.fromEntries(HEADER.map((name, index) => [name, cells[index]])) as CsvRecord);
  return { response, text, records };
}

const byNumber = (records: CsvRecord[], invoice: Pick<InvoiceRecord, "number">) =>
  records.find((record) => record["Invoice Number"] === invoice.number);

test.describe("export", () => {
  test(
    "EXP-01 CSV export of 3 mixed-status invoices: text/csv, header + 3 rows, totals match",
    { annotation: covers(EXPORT) },
    async ({ newApiUser }) => {
      const { api, factory } = await newApiUser("exp01");
      const draft = await factory.createInvoice({ client: `EXP-01 draft ${tag()}`, items: [{ name: "A", qty: 1, price: 100_000 }] });
      const sent = await factory.createInvoice({ client: `EXP-01 sent ${tag()}`, status: "SENT", items: [{ name: "B", qty: 2, price: 75_000 }] });
      const paid = await factory.createInvoice({ client: `EXP-01 paid ${tag()}`, status: "PAID", items: [{ name: "C", qty: 3, price: 40_000 }] });

      const { response, records } = await exportCsv(api);
      expect(response.headers()["content-type"]).toContain("text/csv");
      expect(response.headers()["content-disposition"]).toMatch(/^attachment; filename="invoices-export-\d{4}-\d{2}-\d{2}\.csv"$/);
      expect(records).toHaveLength(3);

      for (const invoice of [draft, sent, paid]) {
        expect(byNumber(records, invoice)).toEqual({
          "Invoice Number": invoice.number,
          "Client Name": invoice.client,
          Status: statusLabel(invoice.status),
          "Issued Date": jakartaDate(invoice.issuedAt),
          "Due Date": invoice.dueAt ? jakartaDate(invoice.dueAt) : "",
          Total: String(invoice.total),
          Currency: "IDR",
        });
      }
      expect(records.map((record) => record.Status).sort()).toEqual(["Draft", "Paid", "Sent"]);
      const sum = records.reduce((acc, record) => acc + Number(record.Total), 0);
      expect(sum).toBe(draft.total + sent.total + paid.total);
    },
  );

  test(
    "EXP-02 ?format=xlsx returns a real .xlsx workbook with numeric amounts and dates",
    { annotation: covers(EXPORT) },
    async ({ newApiUser }) => {
      const { api, factory } = await newApiUser("exp02");
      const invoice = await factory.createInvoice({ client: `=EXP-02 <&> ${tag()}`, dueAt: new Date(Date.now() + 86_400_000) });

      const response = await api.get(`${EXPORT}?format=xlsx`);
      expect(response.status()).toBe(200);
      const headers = response.headers();
      expect(headers["content-type"]).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      expect(headers["content-disposition"]).toMatch(/^attachment; filename="invoices-export-\d{4}-\d{2}-\d{2}\.xlsx"$/);

      const [{ name, rows }] = readXlsx(await response.body());
      expect(name).toBe("Invoices");
      expect(rows[0].map(({ value }) => value)).toEqual(HEADER);
      expect(rows).toHaveLength(2);
      const [number, client, status, issuedOn, dueOn, total, currency] = rows[1];
      expect(number).toMatchObject({ type: "text", value: invoice.number });
      expect(client).toMatchObject({ type: "text", value: invoice.client });
      expect(status.value).toBe(statusLabel(invoice.status));
      expect([issuedOn, dueOn].map(({ type, value }) => [type, excelDate(Number(value))])).toEqual([
        ["number", jakartaDate(invoice.issuedAt)],
        ["number", jakartaDate(invoice.dueAt!)],
      ]);
      expect(total).toEqual({ type: "number", value: invoice.total, format: "#,##0" });
      expect(currency.value).toBe("IDR");
    },
  );

  test(
    "EXP-03 ?status=PAID exports only PAID rows; ?format=pdf and an unknown status are 400",
    { annotation: covers(EXPORT) },
    async ({ newApiUser }) => {
      const { api, factory } = await newApiUser("exp03");
      const paid = await factory.createInvoice({ status: "PAID" });
      await factory.createInvoice({ status: "SENT" });
      await factory.createInvoice();

      const { records } = await exportCsv(api, "&status=PAID");
      expect(records.map((record) => record["Invoice Number"])).toEqual([paid.number]);
      expect(records[0].Status).toBe("Paid");

      const lower = await exportCsv(api, "&status=paid");
      expect(lower.records.map((record) => record["Invoice Number"])).toEqual([paid.number]);
      const all = await exportCsv(api, "&status=ALL");
      expect(all.records).toHaveLength(3);

      expect((await api.get(`${EXPORT}?format=pdf`)).status()).toBe(400);
      expect((await api.get(`${EXPORT}?format=csv&status=BOGUS`)).status()).toBe(400);
    },
  );

  test(
    "EXP-04 user B's export does not contain user A's invoices",
    { annotation: covers(EXPORT) },
    async ({ newApiUser }) => {
      const a = await newApiUser("exp04-a");
      const b = await newApiUser("exp04-b");
      const aInvoice = await a.factory.createInvoice({ client: `EXP-04 A ${tag()}` });
      const bInvoice = await b.factory.createInvoice({ client: `EXP-04 B ${tag()}` });

      const { text, records } = await exportCsv(b.api);
      expect(records.map((record) => record["Invoice Number"])).toEqual([bInvoice.number]);
      expect(text).not.toContain(aInvoice.client);

      // A's invoice number may coincide with B's (numbers are per workspace),
      // so A's side is checked by client name.
      const [{ rows }] = readXlsx(await (await b.api.get(`${EXPORT}?format=xlsx`)).body());
      expect(rows.slice(1).map((row) => row[1].value)).toEqual([bInvoice.client]);

      // An organizationId hint for A's workspace is not an authorisation claim.
      const hinted = await b.api.get(`${EXPORT}?format=csv&organizationId=${encodeURIComponent(a.user.workspace.organizationId)}`);
      expect(hinted.status()).toBe(403);
    },
  );

  test(
    "EXP-05 a formula-like client name is neutralised in the CSV (CSV injection)",
    { annotation: covers(EXPORT) },
    async ({ newApiUser }) => {
      const { api, factory } = await newApiUser("exp05");
      const formula = '=HYPERLINK("http://evil.example","x")';
      const client = await factory.createClient({ name: formula });
      const invoice = await factory.createInvoice({ client: formula, clientId: client.id });
      expect(invoice.client).toBe(formula);

      const { text, records } = await exportCsv(api);
      const record = byNumber(records, invoice);
      expect(record, "the invoice row is exported").toBeDefined();
      const rawLine = text.split("\r\n").find((line) => line.startsWith(`${invoice.number},`)) ?? "";
      test.info().annotations.push(
        { type: "observed-raw-csv-line", description: rawLine },
        { type: "observed-client-cell", description: record!["Client Name"] },
      );

      // The parsed cell is not a formula (no leading = + - @ TAB CR): it is the
      // original text behind a single-quote prefix (escapeCSVCell).
      expect(record!["Client Name"], "client cell must not start a formula").not.toMatch(/^[=+\-@\t\r]/);
      expect(record!["Client Name"]).toBe(`'${formula}`);
      expect(rawLine).toBe(`${invoice.number},"'=HYPERLINK(""http://evil.example"",""x"")",${record!.Status},${record!["Issued Date"]},${record!["Due Date"]},${invoice.total},IDR`);
    },
  );

  test(
    "EXP-06 the exported due date is the Asia/Jakarta calendar date",
    { annotation: covers(EXPORT) },
    async ({ newApiUser }) => {
      const { api, factory } = await newApiUser("exp06");
      const utcToday = new Date().toISOString().slice(0, 10);
      const dueAt = `${utcToday}T17:30:00.000Z`;
      const expected = jakartaDate(dueAt);
      // A DRAFT with a past dueAt stays DRAFT (only SENT/UNPAID turn OVERDUE).
      const invoice = await factory.createInvoice({ dueAt });
      expect(invoice.dueAt).toBe(dueAt);
      expect(expected).not.toBe(utcToday);

      const { records } = await exportCsv(api);
      const record = byNumber(records, invoice);
      expect(record, "the invoice row is exported").toBeDefined();
      test.info().annotations.push(
        { type: "observed-due-date", description: `dueAt ${dueAt} exported as ${record!["Due Date"]}; Jakarta date ${expected}` },
      );

      expect(record!["Due Date"], "due date must be the Asia/Jakarta date").toBe(expected);
    },
  );
});
