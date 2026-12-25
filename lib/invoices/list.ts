import type { Prisma } from "@prisma/client";

import type { DbTx } from "@/lib/db";
import { endOfDay, parseCalendarDate, toInstant } from "@/lib/dates";
import { firstParam, pageInfo, pageWindow, parseListQuery, type ListQuery, type SearchParams } from "@/lib/lists";
import { InvoiceStatusEnum, invoiceStatusValues, type InvoiceStatusValue } from "@/lib/schemas";

export const INVOICE_SORTS = ["created", "number", "client", "issued", "due", "total", "status"] as const;
export type InvoiceSort = (typeof INVOICE_SORTS)[number];

export type InvoiceListQuery = ListQuery<InvoiceSort> & {
  status: InvoiceStatusValue | null;
  clientId: string | null;
  currency: string | null;
  /** Issue date range, calendar dates in the workspace's time zone. */
  from: string | null;
  to: string | null;
};

const calendarDate = (value: string | undefined) => (value && parseCalendarDate(value) ? value : null);

export const parseInvoiceListQuery = (params: SearchParams): InvoiceListQuery => {
  const status = InvoiceStatusEnum.safeParse(firstParam(params.status)?.toUpperCase());
  const currency = firstParam(params.currency)?.trim().toUpperCase();
  return {
    ...parseListQuery(params, INVOICE_SORTS, { sort: "created", dir: "desc" }),
    status: status.success ? status.data : null,
    clientId: firstParam(params.client)?.trim() || null,
    currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null,
    from: calendarDate(firstParam(params.from)),
    to: calendarDate(firstParam(params.to)),
  };
};

/** Every filter except the status, so the status tabs can count the others. */
const filtersWhere = (scope: Prisma.InvoiceWhereInput, query: InvoiceListQuery, timeZone: string): Prisma.InvoiceWhereInput => ({
  AND: [
    scope,
    ...(query.q
      ? [
          {
            OR: [
              { number: { contains: query.q, mode: "insensitive" as const } },
              { client: { contains: query.q, mode: "insensitive" as const } },
              { client_rel: { email: { contains: query.q, mode: "insensitive" as const } } },
            ],
          },
        ]
      : []),
    ...(query.clientId ? [{ clientId: query.clientId }] : []),
    ...(query.currency ? [{ currency: query.currency }] : []),
    ...(query.from ? [{ issuedAt: { gte: toInstant(query.from, timeZone) } }] : []),
    ...(query.to ? [{ issuedAt: { lte: endOfDay(query.to, timeZone) } }] : []),
  ],
});

export const invoiceListWhere = (scope: Prisma.InvoiceWhereInput, query: InvoiceListQuery, timeZone: string): Prisma.InvoiceWhereInput => {
  const where = filtersWhere(scope, query, timeZone);
  return query.status ? { AND: [where, { status: query.status }] } : where;
};

const SORT_FIELDS: Record<InvoiceSort, keyof Prisma.InvoiceOrderByWithRelationInput> = {
  created: "createdAt",
  number: "number",
  client: "client",
  issued: "issuedAt",
  due: "dueAt",
  total: "total",
  status: "status",
};

export const invoiceOrderBy = ({ sort, dir }: Pick<InvoiceListQuery, "sort" | "dir">): Prisma.InvoiceOrderByWithRelationInput[] => [
  sort === "due" ? { dueAt: { sort: dir, nulls: "last" } } : { [SORT_FIELDS[sort]]: dir },
  // A unique last key keeps pages stable when the first one has ties.
  { id: dir },
];

export type StatusCounts = Record<InvoiceStatusValue | "ALL", number>;

export const countInvoicesByStatus = async (db: Pick<DbTx, "invoice">, where: Prisma.InvoiceWhereInput): Promise<StatusCounts> => {
  const groups = await db.invoice.groupBy({ by: ["status"], where, _count: { _all: true } });
  const counts = Object.fromEntries([...invoiceStatusValues, "ALL"].map((status) => [status, 0])) as StatusCounts;
  for (const { status, _count } of groups) {
    counts[status] = _count._all;
    counts.ALL += _count._all;
  }
  return counts;
};

/** One page of the workspace's invoices, with the counts for the status tabs. */
export const listInvoices = async (db: Pick<DbTx, "invoice">, scope: Prisma.InvoiceWhereInput, query: InvoiceListQuery, timeZone: string) => {
  const [invoices, counts] = await Promise.all([
    db.invoice.findMany({ where: invoiceListWhere(scope, query, timeZone), orderBy: invoiceOrderBy(query), ...pageWindow(query) }),
    countInvoicesByStatus(db, filtersWhere(scope, query, timeZone)),
  ]);
  return { invoices, counts, pagination: pageInfo(query, counts[query.status ?? "ALL"]) };
};
