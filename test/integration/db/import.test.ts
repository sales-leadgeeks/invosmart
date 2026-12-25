// IMP-INT-*: CSV import of clients and invoices: dry run, duplicates, retries, ledger rows and access.
// @covers: /api/clients/import, /api/invoices/import (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { readFileSync } from "node:fs";

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST as clientImport } from "@/app/api/clients/import/route";
import { GET as exportInvoices } from "@/app/api/invoices/export/route";
import { POST as invoiceImport } from "@/app/api/invoices/import/route";
import { parseCsv } from "@/lib/import/csv";
import { importInvoices } from "@/lib/import/invoices";
import type { ImportReport } from "@/lib/import/report";
import type { ImportPreview } from "@/lib/import/route";
import { createInvoice } from "@/lib/invoices/service";
import { clearRateLimiters } from "@/lib/rate-limit";

import { createUser, createUserWithWorkspace, db, request, routeParams, signInAs, uid, waitFor } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

type Kind = "clients" | "invoices";
type Options = { numbers?: string; dates?: string; taxInclusive?: boolean; mapping?: Record<string, number>; headers?: string[] };

const send = (kind: Kind, mode: string, content: string | Uint8Array | null, options?: unknown, query = "") => {
  const form = new FormData();
  form.set("mode", mode);
  if (content !== null) form.set("file", new File([content as BlobPart], "data.csv", { type: "text/csv" }));
  if (options !== undefined) form.set("options", typeof options === "string" ? options : JSON.stringify(options));
  const route = kind === "clients" ? clientImport : invoiceImport;
  return route(new NextRequest(`http://localhost:3000/api/${kind}/import${query}`, { method: "POST", body: form, headers: { "x-forwarded-for": `10.77.${uid()}` } }), routeParams({}));
};
const preview = async (kind: Kind, content: string | Uint8Array): Promise<ImportPreview> => {
  const response = await send(kind, "preview", content);
  expect(response.status).toBe(200);
  return (await response.json()).data;
};
/** Runs a step with what the preview suggested, as the page does. */
const run = async (kind: Kind, mode: "check" | "import", content: string | Uint8Array, changes: Options = {}): Promise<ImportReport> => {
  const { headers, mapping, numbers, dates } = await preview(kind, content);
  const response = await send(kind, mode, content, { headers, mapping, numbers, dates, ...changes });
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  return body.data;
};
const codeOf = async (response: Response) => [response.status, (await response.json()).code];
const problems = ({ items }: ImportReport) => Object.fromEntries(items.filter(({ outcome }) => outcome !== "new").map(({ label, problems }) => [label, problems.map(({ code, field }) => (field ? `${field}:${code}` : code))]));

const workspace = async () => {
  const context = await createUserWithWorkspace();
  signInAs(context.user);
  return context;
};
const invoicesOf = (organizationId: string) =>
  db.invoice.findMany({ where: { organizationId }, orderBy: { number: "asc" }, include: { payments: true, events: { orderBy: { createdAt: "asc" } } } });

const CLIENTS = [
  "Nama;Email;Telepon;Mata Uang",
  "PT Maju;Keuangan@Maju.example;'+62 811 000;IDR",
  "Budi Santoso;;;",
  "=HYPERLINK(1);;;USD",
  "budi  SANTOSO;;;",
  "Salah Email;bukan-email;;",
  ";kosong@maju.example;;",
  "Kembar;keuangan@maju.example;;",
  "Mata Uang;;;XYZ",
].join("\r\n");

beforeEach(() => clearRateLimiters());

describe("IMP-INT-01 clients", () => {
  it("previews the columns, checks without writing, imports the valid rows, and adds nothing the second time", async () => {
    const { user, organization } = await workspace();
    expect(await preview("clients", CLIENTS)).toMatchObject({
      headers: ["Nama", "Email", "Telepon", "Mata Uang"],
      rowCount: 8,
      mapping: { name: 0, email: 1, phone: 2, currency: 3 },
      sample: expect.arrayContaining([["PT Maju", "Keuangan@Maju.example", "+62 811 000", "IDR"]]),
    });

    const checked = await run("clients", "check", CLIENTS);
    expect(checked.counts).toEqual({ new: 3, exists: 2, invalid: 3 });
    expect(problems(checked)).toEqual({
      "budi  SANTOSO": ["NAME_EXISTS"],
      Kembar: ["EMAIL_EXISTS"],
      "Salah Email": ["email:INVALID_EMAIL"],
      "kosong@maju.example": ["name:REQUIRED"],
      "Mata Uang": ["currency:UNSUPPORTED_CURRENCY"],
    });
    expect(checked.items.find(({ label }) => label === "Kembar")?.rows).toEqual([8]);
    expect(await db.client.count({ where: { organizationId: organization.id } })).toBe(0);

    expect(await run("clients", "import", CLIENTS)).toMatchObject({ created: 3, counts: { exists: 2, invalid: 3 } });
    const clients = await db.client.findMany({ where: { organizationId: organization.id }, orderBy: { name: "asc" } });
    // Where a symbol sorts depends on the server, so compare in one order.
    expect(clients.map(({ name, email, phone, currency, userId }) => [name, email, phone, currency, userId]).sort()).toEqual([
      // Stored as typed: an export protects it again.
      ["=HYPERLINK(1)", null, null, "USD", user.id],
      ["Budi Santoso", null, null, "IDR", user.id],
      ["PT Maju", "keuangan@maju.example", "+62 811 000", "IDR", user.id],
    ]);
    expect(await run("clients", "import", CLIENTS)).toMatchObject({ created: 0, counts: { new: 0, exists: 5, invalid: 3 } });

    const audits = await waitFor(async () => {
      const rows = await db.auditLog.findMany({ where: { tenantId: organization.id, action: "CLIENT_IMPORT" }, orderBy: { createdAt: "asc" } });
      return rows.length === 2 && rows;
    });
    expect(audits[0].details).toMatchObject({ created: 3, exists: 2, invalid: 3, rows: 8, fileHash: expect.stringMatching(/^[0-9a-f]{64}$/) });
  });

  it("does not create a client twice when the button is pressed twice", async () => {
    const { organization } = await workspace();
    const results = await Promise.all([run("clients", "import", "name\nTanpa Email"), run("clients", "import", "name\nTanpa Email")]);
    expect(results.map(({ created }) => created).sort()).toEqual([0, 1]);
    expect(await db.client.count({ where: { organizationId: organization.id } })).toBe(1);
  });
});

const INVOICES = [
  "Invoice Number,Client Name,Issue Date,Due Date,Status,Paid Date,Currency,Item,Quantity,Price,Tax Rate,Total",
  "A-1,PT Maju,31/01/2026,14/02/2026,Paid,10/02/2026,IDR,Design,2,\"1,000,000\",11%,\"2,775,000\"",
  "A-1,PT Maju,,,,,,Hosting,1,\"500,000\",11%,",
  "A-2,Acme,01/02/2026,,Sent,,USD,Consulting,1.5,80.50,,120.75",
  "INV-202601-007,Acme,05/01/2026,,Draft,,USD,Mixed A,1,100,10%,",
  "INV-202601-007,Acme,05/01/2026,,Draft,,USD,Mixed B,1,50,,",
].join("\n");

describe("IMP-INT-02 invoices", () => {
  it("imports line items grouped by number, with a real payment for the paid one", async () => {
    const { user, organization } = await workspace();
    await db.taxRate.create({ data: { organizationId: organization.id, name: "PPN", rateBps: 1_100 } });
    const client = await db.client.create({ data: { name: "pt  maju", userId: user.id, organizationId: organization.id } });

    const checked = await run("invoices", "check", INVOICES);
    expect(checked.counts).toEqual({ new: 3, exists: 0, invalid: 0 });
    expect(checked.items.map(({ label, rows, warnings, invoice }) => [label, rows, warnings.map(({ code }) => code), invoice?.total, invoice?.status])).toEqual([
      ["A-1", [2, 3], [], 2_775_000, "PAID"],
      ["A-2", [4], ["CLIENT_UNKNOWN"], 12_075, "SENT"],
      ["INV-202601-007", [5, 6], ["CLIENT_UNKNOWN"], 16_000, "DRAFT"],
    ]);
    expect(await db.invoice.count({ where: { organizationId: organization.id } })).toBe(0);

    expect(await run("invoices", "import", INVOICES)).toMatchObject({ created: 3, remaining: 0, interrupted: false });
    const [paid, sent, draft] = await invoicesOf(organization.id);
    expect(paid).toMatchObject({ number: "A-1", status: "PAID", clientId: client.id, subtotal: 2_500_000, tax: 275_000, total: 2_775_000, paid: 2_775_000, taxes: [{ name: "PPN", rateBps: 1_100, base: 2_500_000, amount: 275_000 }] });
    expect(paid.items).toEqual([{ name: "Design", qty: 2, price: 1_000_000 }, { name: "Hosting", qty: 1, price: 500_000 }]);
    // Midnight in Jakarta, and the end of the due day.
    expect([paid.issuedAt, paid.dueAt, paid.paidAt].map((date) => date?.toISOString())).toEqual(["2026-01-30T17:00:00.000Z", "2026-02-14T16:59:59.000Z", "2026-02-09T17:00:00.000Z"]);
    expect(paid.payments).toEqual([expect.objectContaining({ paidAmount: 2_775_000, paidCurrency: "IDR", method: "other", gatewayProvider: null })]);
    expect(paid.events.map(({ type }) => type)).toEqual(["CREATED", "ISSUED", "PAYMENT_RECORDED", "PAID"]);
    expect(paid.events[0].data).toMatchObject({ source: "import" });
    expect(sent).toMatchObject({ status: "SENT", total: 12_075, paid: 0, dueAt: null, clientId: null, items: [{ name: "Consulting (1.5 × $80.50)", qty: 1, price: 12_075 }] });
    expect(draft).toMatchObject({ status: "DRAFT", total: 16_000, tax: 1_000 });

    // The next invoice of January does not reuse the imported number.
    const next = await createInvoice(db, { organizationId: organization.id, userId: user.id, source: "app" }, { client: "X", items: [{ name: "x", qty: 1, price: 1 }], currency: "IDR", dueAt: null, issuedAt: new Date("2026-01-20T00:00:00Z") });
    expect(next.number).toBe("INV-202601-008");
  });

  it("adds nothing when the same file comes again, and only what is new in a longer one", async () => {
    const { organization } = await workspace();
    await run("invoices", "import", INVOICES);
    const again = await run("invoices", "import", INVOICES);
    expect(again).toMatchObject({ created: 0, counts: { new: 0, exists: 3, invalid: 0 } });
    expect(await run("invoices", "import", `${INVOICES}\nA-3,Acme,01/02/2026,,Draft,,USD,New,1,5,,`)).toMatchObject({ created: 1, counts: { exists: 3 } });
    expect(await db.payment.count({ where: { invoice: { organizationId: organization.id } } })).toBe(1);
  });

  it("creates each invoice once when two requests run at the same time", async () => {
    const { organization } = await workspace();
    const results = await Promise.all([run("invoices", "import", INVOICES), run("invoices", "import", INVOICES)]);
    expect(results.reduce((sum, { created }) => sum + created!, 0)).toBe(3);
    const invoices = await invoicesOf(organization.id);
    expect(invoices).toHaveLength(3);
    expect(invoices[0].payments).toHaveLength(1);
  });

  it("goes on where a request ran out of time", async () => {
    const { user, organization } = await workspace();
    const actor = { organizationId: organization.id, userId: user.id, source: "app" };
    const { headers, mapping } = await preview("invoices", INVOICES);
    const options = { headers, mapping: mapping as Record<string, number>, numbers: "point", dates: "dmy", taxInclusive: false } as const;
    const table = parseCsv(new TextEncoder().encode(INVOICES));
    expect(await importInvoices(db, actor, table, options, "hash", -1)).toMatchObject({ created: 0, remaining: 3 });
    expect(await importInvoices(db, actor, table, options, "hash")).toMatchObject({ created: 3, remaining: 0 });
  });

  it("explains every problem of an invoice and leaves it out completely", async () => {
    const { organization } = await workspace();
    const header = "Number,Client,Date,Due,Status,Paid Date,Currency,Item,Qty,Price,Tax Rate,Total";
    const rows = [
      "OK,Acme,01/02/2026,,Sent,,USD,Work,1,10,,",
      ",Acme,01/02/2026,,Sent,,USD,Work,1,10,,",
      "E-1,,2026-02-30,01/01/2026,Lunasss,,ZZZ,,0,1.234.5,150,",
      "E-2,Acme,01/02/2026,01/01/2026,Sent,,USD,Work,1,10.505,,",
      "E-3,Acme,01/02/2026,,Sent,,USD,Work,1,10,,11",
      "E-4,Acme,01/02/2026,,Sent,,USD,Work,1,10,,",
      "E-4,Beta,01/02/2026,,Sent,,USD,Work,1,-5,,",
      "E-5,Acme,01/02/2026,,Paid,01/01/2999,USD,Work,1,10,,",
      "E-6,Acme,01/02/2026,,Paid,,USD,Work,1,0,,",
      `E-7,Acme,01/02/2026,,Sent,,USD,${"x".repeat(201)},1,10,,`,
    ];
    const csv = [header, ...rows].join("\n");
    const report = await run("invoices", "check", csv, { numbers: "point" });
    expect(report.counts).toEqual({ new: 1, exists: 0, invalid: 8 });
    expect(problems(report)).toEqual({
      Acme: ["number:REQUIRED"],
      "E-1": ["client:REQUIRED", "issuedOn:INVALID_DATE", "status:INVALID_STATUS", "currency:UNSUPPORTED_CURRENCY", "taxRate:INVALID_RATE", "item:REQUIRED", "price:INVALID_AMOUNT", "quantity:INVALID_QUANTITY"],
      "E-2": ["dueOn:DUE_BEFORE_ISSUE", "price:INVALID_AMOUNT"],
      "E-3": ["total:TOTAL_DIFFERS"],
      "E-4": ["client:ROWS_DISAGREE", "price:INVALID_AMOUNT"],
      "E-5": ["paidOn:PAID_IN_FUTURE"],
      "E-6": ["status:PAID_WITHOUT_AMOUNT"],
      "E-7": ["item:TOO_LONG"],
    });
    expect(report.items.find(({ label }) => label === "E-3")?.problems[0].params).toEqual({ stated: "$11.00", computed: "$10.00" });
    expect(await run("invoices", "import", csv, { numbers: "point" })).toMatchObject({ created: 1 });
    expect((await invoicesOf(organization.id)).map(({ number }) => number)).toEqual(["OK"]);
  });

  it("imports the example files, and this app's own export into another workspace", async () => {
    for (const locale of ["en", "id"]) {
      const { user, organization } = await workspace();
      const file = readFileSync(`public/examples/invoices-${locale}.csv`);
      await run("clients", "import", readFileSync(`public/examples/clients-${locale}.csv`));
      expect(await run("invoices", "import", file)).toMatchObject({ created: 2, counts: { invalid: 0 } });
      const source = await invoicesOf(organization.id);
      expect(source.every(({ clientId }) => clientId)).toBe(true);

      const csv = await (await exportInvoices(request("/api/invoices/export?format=csv", { headers: { "accept-language": locale } }), routeParams({}))).text();
      const other = await createUserWithWorkspace();
      signInAs(other.user);
      expect(await run("invoices", "import", csv, { numbers: "point" })).toMatchObject({ created: 2, counts: { invalid: 0 } });
      const copies = await invoicesOf(other.organization.id);
      const summary = (rows: typeof source) => rows.map(({ number, status, total, currency, paid, issuedAt }) => [number, status, total, currency, paid, issuedAt.toISOString()]);
      expect(summary(copies)).toEqual(summary(source));
      expect(user.id).not.toBe(other.user.id);
    }
  });
});

describe("IMP-INT-03 requests that are refused", () => {
  it("does not read binary, empty, oversized or changed files, or impossible column choices", async () => {
    await workspace();
    expect(await codeOf(await send("clients", "preview", new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])))).toEqual([400, "IMPORT_NOT_CSV"]);
    expect(await codeOf(await send("clients", "preview", null))).toEqual([400, "IMPORT_EMPTY"]);
    expect(await codeOf(await send("clients", "preview", `name\n${"x".repeat(2_000_001)}`))).toEqual([413, "IMPORT_FILE_TOO_LARGE"]);
    expect((await send("clients", "delete", "name\nx")).status).toBe(400);
    const base = { headers: ["name", "email"], numbers: "comma", dates: "dmy" };
    const csv = "name,email\nx,";
    expect(await codeOf(await send("clients", "import", csv, "{"))).toEqual([400, "INVALID_JSON"]);
    expect(await codeOf(await send("clients", "import", csv, { ...base, mapping: {} }))).toEqual([400, "IMPORT_COLUMN_MISSING"]);
    for (const mapping of [{ name: 2 }, { name: 0, email: 0 }, { name: 0, organizationId: 1 }]) {
      expect(await codeOf(await send("clients", "import", csv, { ...base, mapping }))).toEqual([400, "IMPORT_BAD_MAPPING"]);
    }
    expect(await codeOf(await send("clients", "import", "email,name\nx,", { ...base, mapping: { name: 0 } }))).toEqual([409, "IMPORT_FILE_CHANGED"]);
    expect(await codeOf(await send("invoices", "check", "number,client,date\n1,a,b", { ...base, headers: ["number", "client", "date"], mapping: { number: 0, client: 1, issuedOn: 2 } }))).toEqual([400, "IMPORT_COLUMN_MISSING"]);
  });

  it("needs write access to the workspace it writes to, and matches only its own rows", async () => {
    const owner = await workspace();
    await run("clients", "import", "name,email\nRahasia,rahasia@a.example");
    await run("invoices", "import", INVOICES);
    const viewer = await createUser();
    await db.membership.create({ data: { organizationId: owner.organization.id, userId: viewer.id, role: "VIEWER" } });
    await db.user.update({ where: { id: viewer.id }, data: { activeOrganizationId: owner.organization.id } });
    const calls = (query = "") => Promise.all((["clients", "invoices"] as const).map(async (kind) => (await send(kind, "preview", "name\nx", undefined, query)).status));
    signInAs(viewer);
    expect(await calls()).toEqual([403, 403]);
    signInAs(null);
    expect(await calls()).toEqual([401, 401]);

    const stranger = await workspace();
    expect(await calls(`?organizationId=${owner.organization.id}`)).toEqual([403, 403]);
    // The same email and numbers are free in another workspace and tell nothing about this one.
    expect(await run("clients", "check", "name,email\nRahasia,rahasia@a.example")).toMatchObject({ counts: { new: 1, exists: 0 } });
    const invoices = await run("invoices", "import", INVOICES);
    expect(invoices).toMatchObject({ created: 3 });
    expect((await invoicesOf(stranger.organization.id)).every(({ clientId }) => clientId === null)).toBe(true);
  });
});
