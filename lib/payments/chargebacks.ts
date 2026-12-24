import type { Prisma } from '@prisma/client';

import type { Db } from '@/lib/db';
import { publish } from '@/lib/events/publish';
import { logger } from '@/lib/logger';

export const isChargeback = (transactionStatus: unknown): boolean =>
  ['chargeback', 'partial_chargeback'].includes(String(transactionStatus ?? '').toLowerCase());

/**
 * The client disputes a card payment with their bank. How it ends is decided
 * at the provider, so the ledger stays as it is and a person is asked to look.
 */
export const reportChargeback = async (db: Db, provider: string, where: Prisma.PaymentAttemptWhereInput, reference: string): Promise<void> => {
  const attempt = await db.paymentAttempt.findFirst({ where: { ...where, provider }, include: { invoice: true } });
  if (!attempt?.invoice?.organizationId) {
    logger.warn('A disputed payment matches no invoice', { provider });
    return;
  }
  const { id, organizationId, number, client } = attempt.invoice;
  await publish(db, organizationId, [
    { id: `dispute_${provider}_${reference}`, notification: { type: 'paymentDisputed', href: `/app/invoices/${id}`, data: { number, client } } },
  ]);
};
