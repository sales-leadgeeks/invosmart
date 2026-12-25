import type { Prisma } from "@prisma/client";

import { fromDateColumn, toCalendarDate, type CalendarDate } from "@/lib/dates";
import type { DbTx } from "@/lib/db";
import { categoryName } from "@/lib/expenses/categories";
import type { MessageKey, Translate } from "@/lib/i18n/core";
import { readLineItems } from "@/lib/invoices/documents";
import { balanceDue } from "@/lib/invoices/ledger";
import { paymentMethodKey } from "@/lib/payments/methods";
import { quoteState } from "@/lib/quotes/service";
import { frequencyOf } from "@/lib/recurring/schedule";
import { readPages } from "@/lib/spreadsheet/pages";
import { dateCell, money, type Cell, type Row, type Sheet } from "@/lib/spreadsheet/table";
import { readTaxLines } from "@/lib/tax";

type ExportContext = { organizationId: string; timeZone: string; t: Translate };

const COLUMN_WIDTHS: Partial<Record<string, number>> = { client: 30, name: 30, notes: 40, note: 40, reason: 40, address: 40, email: 30, item: 40, vendor: 30, reference: 30 };

const oldestFirst = [{ createdAt: "asc" }, { id: "asc" }] satisfies Prisma.InvoiceOrderByWithRelationInput[];

/** Every business record of a workspace as one workbook, a sheet per kind. Run it in a repeatable-read transaction. */
export const workspaceSheets = (tx: DbTx, { organizationId, timeZone, t }: ExportContext): Sheet[] => {
  const where = { organizationId };
  const today = toCalendarDate(new Date(), timeZone);
  const day = (at: Date | null): Cell => dateCell(at && toCalendarDate(at, timeZone));

  const sheet = <Item,>(
    title: MessageKey,
    columns: readonly string[],
    read: (page: { skip: number; take: number }) => Promise<Item[]>,
    toRows: (item: Item) => Row[],
  ): Sheet => ({
    name: t(title),
    columns: columns.map((column) => ({ header: t(`workspaceExport.columns.${column}` as MessageKey), width: COLUMN_WIDTHS[column] ?? 16 })),
    rows: (async function* () {
      for await (const item of readPages(read)) yield* toRows(item);
    })(),
  });

  const amounts = ({ subtotal, discount, tax, total, currency }: { subtotal: number; discount: number; tax: number; total: number; currency: string }): Cell[] => [
    currency,
    money(subtotal, currency),
    money(discount, currency),
    money(tax, currency),
    money(total, currency),
  ];
  const method = (value: string | null): string | null => {
    const key = paymentMethodKey(value);
    return key ? t(key) : value;
  };

  return [
    sheet(
      "invoices.title",
      ["number", "client", "status", "issuedOn", "dueOn", "paidOn", "currency", "subtotal", "discount", "tax", "total", "paid", "credited", "balance", "notes"],
      (page) => tx.invoice.findMany({ where, orderBy: oldestFirst, ...page }),
      (invoice) => [
        [
          invoice.number,
          invoice.client,
          t(`invoices.status.${invoice.status.toLowerCase()}` as MessageKey),
          day(invoice.issuedAt),
          day(invoice.dueAt),
          day(invoice.paidAt),
          ...amounts(invoice),
          money(invoice.paid, invoice.currency),
          money(invoice.credited, invoice.currency),
          money(balanceDue(invoice), invoice.currency),
          invoice.notes,
        ],
      ],
    ),
    sheet(
      "workspaceExport.items",
      ["number", "item", "quantity", "price", "currency", "taxes"],
      (page) => tx.invoice.findMany({ where, orderBy: oldestFirst, ...page }),
      (invoice) => {
        const documentTaxes = readTaxLines(invoice).map(({ name, rateBps }) => ({ name, rateBps }));
        return readLineItems(invoice.items).map(({ name, qty, price, taxes }) => [
          invoice.number,
          name,
          qty,
          money(price, invoice.currency),
          invoice.currency,
          (taxes ?? documentTaxes).map((tax) => `${tax.name} ${tax.rateBps / 100}%`).join(", "),
        ]);
      },
    ),
    sheet(
      "workspaceExport.payments",
      ["number", "paidOn", "currency", "amount", "refunded", "method", "provider", "reference", "note"],
      (page) => tx.payment.findMany({ where: { invoice: where }, orderBy: oldestFirst, include: { invoice: { select: { number: true } } }, ...page }),
      (payment) => [
        [
          payment.invoice.number,
          day(payment.paidAt),
          payment.paidCurrency,
          money(payment.paidAmount, payment.paidCurrency),
          money(payment.refundedAmount, payment.paidCurrency),
          method(payment.method),
          payment.gatewayProvider,
          payment.gatewayPaymentId,
          payment.note,
        ],
      ],
    ),
    sheet(
      "workspaceExport.creditNotes",
      ["creditNote", "number", "issuedOn", "currency", "amount", "tax", "reason"],
      (page) => tx.creditNote.findMany({ where: { invoice: where }, orderBy: oldestFirst, include: { invoice: { select: { number: true } } }, ...page }),
      (note) => [[note.number, note.invoice.number, day(note.issuedAt), note.currency, money(note.amount, note.currency), money(note.tax, note.currency), note.reason]],
    ),
    sheet(
      "expenses.title",
      ["spentOn", "vendor", "category", "client", "currency", "amount", "tax", "note"],
      (page) => tx.expense.findMany({ where, orderBy: oldestFirst, include: { category: true, client: { select: { name: true } } }, ...page }),
      (expense) => [
        [
          dateCell(fromDateColumn(expense.spentOn)),
          expense.vendor,
          categoryName(expense.category, t),
          expense.client?.name ?? null,
          expense.currency,
          money(expense.amount, expense.currency),
          money(expense.tax, expense.currency),
          expense.note,
        ],
      ],
    ),
    sheet(
      "nav.clients",
      ["name", "company", "email", "phone", "address", "taxId", "currency", "notes"],
      (page) => tx.client.findMany({ where, orderBy: oldestFirst, ...page }),
      (client) => [[client.name, client.company, client.email, client.phone, client.address, client.taxId, client.currency, client.notes]],
    ),
    sheet(
      "quotes.title",
      ["quote", "client", "status", "issuedOn", "validUntil", "currency", "subtotal", "discount", "tax", "total", "notes"],
      (page) => tx.quote.findMany({ where, orderBy: oldestFirst, ...page }),
      (quote) => [
        [
          quote.number,
          quote.client,
          t(`quotes.states.${quoteState(quote, today)}`),
          dateCell(quote.issuedOn as CalendarDate),
          dateCell(quote.validUntil as CalendarDate | null),
          ...amounts(quote),
          quote.notes,
        ],
      ],
    ),
    sheet(
      "recurring.title",
      ["client", "status", "frequency", "nextOn", "currency", "subtotal", "discount", "tax", "total", "notes"],
      (page) => tx.recurringInvoice.findMany({ where, orderBy: oldestFirst, ...page }),
      (schedule) => [
        [
          schedule.client,
          t(`recurring.statuses.${schedule.status}`),
          t(`recurring.frequencies.${frequencyOf(schedule)}`),
          dateCell(schedule.nextOn as CalendarDate | null),
          ...amounts(schedule),
          schedule.notes,
        ],
      ],
    ),
    sheet(
      "templates.title",
      ["name", "client", "currency", "subtotal", "discount", "tax", "total", "notes"],
      (page) => tx.invoiceTemplate.findMany({ where, orderBy: oldestFirst, ...page }),
      (template) => [[template.name, template.client, ...amounts(template), template.notes]],
    ),
  ];
};
