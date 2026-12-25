import type { Prisma } from "@prisma/client";

import type { DbTx } from "@/lib/db";
import { pageInfo, pageWindow, parseListQuery, type ListQuery, type SearchParams } from "@/lib/lists";

export const PAYMENT_SORTS = ["paid", "client", "invoice", "amount"] as const;
export type PaymentListQuery = ListQuery<(typeof PAYMENT_SORTS)[number]>;

export const parsePaymentListQuery = (params: SearchParams): PaymentListQuery =>
  parseListQuery(params, PAYMENT_SORTS, { sort: "paid", dir: "desc" });

const orderBy = ({ sort, dir }: PaymentListQuery): Prisma.PaymentOrderByWithRelationInput => {
  switch (sort) {
    case "client":
      return { invoice: { client: dir } };
    case "invoice":
      return { invoice: { number: dir } };
    case "amount":
      return { paidAmount: dir };
    default:
      return { paidAt: dir };
  }
};

/** One page of the money received by the workspace, each with its latest receipt. */
export const listPayments = async (db: Pick<DbTx, "payment">, scope: Prisma.InvoiceWhereInput, query: PaymentListQuery) => {
  const contains = { contains: query.q, mode: "insensitive" as const };
  const where: Prisma.PaymentWhereInput = {
    invoice: scope,
    ...(query.q ? { OR: [{ invoice: { number: contains } }, { invoice: { client: contains } }, { receipts: { some: { receiptNo: contains } } }] } : {}),
  };
  const [payments, total] = await Promise.all([
    db.payment.findMany({
      where,
      orderBy: [orderBy(query), { id: query.dir }],
      ...pageWindow(query),
      include: {
        invoice: { select: { id: true, number: true, client: true } },
        receipts: { select: { id: true, receiptNo: true, verifyToken: true }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    }),
    db.payment.count({ where }),
  ]);
  return { payments, pagination: pageInfo(query, total) };
};
