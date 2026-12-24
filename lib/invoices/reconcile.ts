import type { Db } from "@/lib/db";

import { refreshInvoiceBalance } from "./ledger";

/**
 * Invoices whose stored balance does not follow from their payments. The app
 * never leaves one behind; the release before payments were stored does, while
 * it still runs during a deploy: "mark as paid" without a payment, and a payment
 * without the balance.
 */
export const findUnbalanced = async (db: Pick<Db, "$queryRaw">): Promise<string[]> => {
  const rows = await db.$queryRaw<Array<{ id: string }>>`
    SELECT i."id"
    FROM "Invoice" i
    LEFT JOIN (
      SELECT "invoiceId", sum("paidAmountMinor" - "refundedAmountMinor") AS "net", bool_or("refundedAmountMinor" < "paidAmountMinor") AS "received"
      FROM "Payment"
      GROUP BY "invoiceId"
    ) p ON p."invoiceId" = i."id"
    WHERE i."paidMinor" <> COALESCE(p."net", 0)
      OR (i."status" = 'PAID' AND i."totalMinor" > i."creditedMinor" AND NOT COALESCE(p."received", false))
    ORDER BY i."id"`;
  return rows.map(({ id }) => id);
};

/** Records the payment that "mark as paid" stood for, then derives the balance again. Doing it twice changes nothing. */
export const balanceInvoice = (db: Db, id: string): Promise<void> =>
  db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${id} FOR UPDATE`;
    const invoice = await tx.invoice.findUnique({ where: { id }, include: { payments: true } });
    if (!invoice) return;
    const missing = invoice.total - invoice.credited;
    if (invoice.status === "PAID" && missing > 0 && !invoice.payments.some(({ paidAmount, refundedAmount }) => refundedAmount < paidAmount)) {
      await tx.payment.create({ data: { invoiceId: id, paidAmount: missing, paidCurrency: invoice.currency, paidAt: invoice.paidAt ?? invoice.updatedAt, method: "other" } });
    }
    await refreshInvoiceBalance(tx, id);
  });
