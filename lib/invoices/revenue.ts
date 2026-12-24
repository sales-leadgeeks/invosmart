import type { Prisma } from "@prisma/client";

import { fromBigInt, type DbTx } from "@/lib/db";
import { sortCurrencyTotals, sumByCurrency, type MoneyTotal } from "@/lib/money";

type RevenueDb = Pick<DbTx, "invoice">;

/** Invoice totals per currency. `where` must already carry the workspace scope. */
export const sumInvoicesByCurrency = async (db: RevenueDb, where: Prisma.InvoiceWhereInput): Promise<MoneyTotal[]> => {
  const groups = await db.invoice.groupBy({ by: ["currency"], where, _sum: { total: true } });
  return sortCurrencyTotals(
    groups.map((group) => ({ currency: group.currency, amount: fromBigInt(group._sum.total ?? BigInt(0)) })),
  );
};

/** Paid revenue per currency for each of `clientIds`, in one query. */
export const paidRevenueByClient = async (
  db: RevenueDb,
  scope: Prisma.InvoiceWhereInput,
  clientIds: string[],
): Promise<Map<string, MoneyTotal[]>> => {
  const groups = clientIds.length
    ? await db.invoice.groupBy({
        by: ["clientId", "currency"],
        where: { ...scope, clientId: { in: clientIds }, status: "PAID" },
        _sum: { total: true },
      })
    : [];
  const byClient = new Map<string, MoneyTotal[]>(clientIds.map((id) => [id, []]));
  for (const { clientId, currency, _sum } of groups) {
    if (clientId) byClient.get(clientId)?.push({ currency, amount: fromBigInt(_sum.total ?? BigInt(0)) });
  }
  for (const [id, totals] of byClient) byClient.set(id, sumByCurrency(totals));
  return byClient;
};
