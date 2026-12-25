import type { DbTx } from '@/lib/db';

type RawQueryClient = Pick<DbTx, '$queryRaw'>;

/**
 * Row locks held until the end of the transaction. A transaction that needs
 * both takes the attempt first, then the invoice; the other order can deadlock.
 */
export async function lockPaymentAttempt(tx: RawQueryClient, attemptId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "PaymentAttempt" WHERE id = ${attemptId} FOR UPDATE`;
}

export async function lockInvoice(tx: RawQueryClient, invoiceId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${invoiceId} FOR UPDATE`;
}
