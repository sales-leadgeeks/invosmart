import type { Prisma } from "@prisma/client";

import type { DbTx } from "@/lib/db";
import { DEFAULT_CURRENCY } from "@/lib/money";

/** The currencies of a workspace's invoices, most used first. `scope` comes from the resolved workspace. */
export const getInvoiceCurrencies = async (db: Pick<DbTx, "invoice">, scope: Prisma.InvoiceWhereInput): Promise<string[]> => {
  const groups = await db.invoice.groupBy({ by: ["currency"], where: scope, _count: { _all: true } });
  return groups.sort((a, b) => b._count._all - a._count._all || a.currency.localeCompare(b.currency)).map(({ currency }) => currency);
};

/** The requested currency when the workspace uses it, else the first one. */
export const pickCurrency = (currencies: string[], requested?: string | null): string => {
  const code = requested?.trim().toUpperCase();
  return (code && currencies.includes(code) ? code : currencies[0]) ?? DEFAULT_CURRENCY;
};
