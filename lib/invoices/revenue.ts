import type { Prisma } from "@prisma/client";

import { fromBigInt, type DbTx } from "@/lib/db";
import { OPEN_STATUSES } from "@/lib/invoices/ledger";
import { sortCurrencyTotals, sumByCurrency, type MoneyTotal } from "@/lib/money";

type RevenueDb = Pick<DbTx, "invoice">;

/** Money received per currency, net of refunds. `where` must already carry the workspace scope. */
export const receivedByCurrency = async (db: RevenueDb, where: Prisma.InvoiceWhereInput): Promise<MoneyTotal[]> => {
  const groups = await db.invoice.groupBy({ by: ["currency"], where: { AND: [where, { paid: { gt: 0 } }] }, _sum: { paid: true } });
  return sortCurrencyTotals(groups.map(({ currency, _sum }) => ({ currency, amount: fromBigInt(_sum.paid ?? 0) })));
};

/** Payments per currency, net of refunds, for example of one month. `where` must carry the scope of their invoices. */
export const paymentsByCurrency = async (db: Pick<DbTx, "payment">, where: Prisma.PaymentWhereInput): Promise<MoneyTotal[]> => {
  const groups = await db.payment.groupBy({ by: ["paidCurrency"], where, _sum: { paidAmount: true, refundedAmount: true } });
  return sortCurrencyTotals(
    groups.map(({ paidCurrency, _sum }) => ({
      currency: paidCurrency,
      amount: fromBigInt(_sum.paidAmount ?? 0) - fromBigInt(_sum.refundedAmount ?? 0),
    })),
  );
};

/** What clients still owe on issued invoices, per currency. */
export const outstandingByCurrency = async (db: RevenueDb, where: Prisma.InvoiceWhereInput): Promise<MoneyTotal[]> => {
  const groups = await db.invoice.groupBy({
    by: ["currency"],
    where: { AND: [where, { status: { in: [...OPEN_STATUSES] } }] },
    _sum: { total: true, paid: true, credited: true },
  });
  return sortCurrencyTotals(
    groups.map(({ currency, _sum }) => ({
      currency,
      amount: fromBigInt(_sum.total ?? 0) - fromBigInt(_sum.paid ?? 0) - fromBigInt(_sum.credited ?? 0),
    })),
  );
};

/** Money received per currency for each of `clientIds`, in one query. */
export const paidRevenueByClient = async (
  db: RevenueDb,
  scope: Prisma.InvoiceWhereInput,
  clientIds: string[],
): Promise<Map<string, MoneyTotal[]>> => {
  const groups = clientIds.length
    ? await db.invoice.groupBy({
        by: ["clientId", "currency"],
        where: { ...scope, clientId: { in: clientIds }, paid: { gt: 0 } },
        _sum: { paid: true },
      })
    : [];
  const byClient = new Map<string, MoneyTotal[]>(clientIds.map((id) => [id, []]));
  for (const { clientId, currency, _sum } of groups) {
    if (clientId) byClient.get(clientId)?.push({ currency, amount: fromBigInt(_sum.paid ?? 0) });
  }
  for (const [id, totals] of byClient) byClient.set(id, sumByCurrency(totals));
  return byClient;
};
