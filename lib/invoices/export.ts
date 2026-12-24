import type { Prisma } from "@prisma/client";

import { toCalendarDate } from "@/lib/dates";
import type { DbTx } from "@/lib/db";
import type { MessageKey, Translate } from "@/lib/i18n/core";
import { invoiceListWhere, invoiceOrderBy, type InvoiceListQuery } from "@/lib/invoices/list";
import { dateCell, money, type Row, type Sheet } from "@/lib/spreadsheet/table";

const PAGE_SIZE = 1_000;

const exportSelect = { number: true, client: true, status: true, issuedAt: true, dueAt: true, total: true, currency: true } as const;

/** Reads `query` a page at a time; run it in a repeatable-read transaction, so the pages fit together. */
async function* readPages<T>(query: (page: { skip: number; take: number }) => Promise<T[]>) {
  for (let skip = 0; ; skip += PAGE_SIZE) {
    const rows = await query({ skip, take: PAGE_SIZE });
    yield* rows;
    if (rows.length < PAGE_SIZE) return;
  }
}

type InvoiceExport = { scope: Prisma.InvoiceWhereInput; query: InvoiceListQuery; timeZone: string; t: Translate };

/** The invoices of the list on screen: same filters, same order. */
export const invoiceSheet = (tx: Pick<DbTx, "invoice">, { scope, query, timeZone, t }: InvoiceExport): Sheet => {
  const where = invoiceListWhere(scope, query, timeZone);
  const orderBy = invoiceOrderBy(query);
  async function* rows(): AsyncGenerator<Row> {
    for await (const invoice of readPages((page) => tx.invoice.findMany({ where, orderBy, select: exportSelect, ...page }))) {
      yield [
        invoice.number,
        invoice.client,
        t(`invoices.status.${invoice.status.toLowerCase()}` as MessageKey),
        dateCell(toCalendarDate(invoice.issuedAt, timeZone)),
        dateCell(invoice.dueAt && toCalendarDate(invoice.dueAt, timeZone)),
        money(invoice.total, invoice.currency),
        invoice.currency,
      ];
    }
  }
  return {
    name: t("invoices.title"),
    columns: [
      { header: t("spreadsheet.invoice.number"), width: 20 },
      { header: t("spreadsheet.invoice.client"), width: 32 },
      { header: t("spreadsheet.invoice.status") },
      { header: t("spreadsheet.invoice.issuedOn") },
      { header: t("spreadsheet.invoice.dueOn") },
      { header: t("spreadsheet.invoice.total"), width: 18 },
      { header: t("spreadsheet.invoice.currency"), width: 10 },
    ],
    rows: rows(),
  };
};
