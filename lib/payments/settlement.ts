/**
 * Cross-provider settlement guard.
 *
 * Each webhook route runs in its own transaction, so two providers (or two
 * attempts) settling the same invoice must be serialised on shared rows:
 *
 *  1. The PaymentAttempt row is locked at the start of the transaction. Two
 *     events for the SAME attempt (for example a Midtrans capture and
 *     settlement arriving together) queue here, and the second one decides its
 *     transition from the fresh, committed status.
 *  2. The invoice row is locked before its status and Payment rows are read, so
 *     what another settlement, a manual payment or a void committed is seen.
 *  3. A Payment of this attempt is a replay. Money for an invoice that an
 *     online payment already settled, that is void, or that now has another
 *     currency, has to be refunded. Everything else is recorded, also when the invoice was
 *     marked paid by hand: that needs a person to look at it.
 */
import type { DbTx, PaymentRow } from '@/lib/db';
import { publish } from '@/lib/events/publish';
import { overpaid, refreshInvoiceBalance } from '@/lib/invoices/ledger';

import { lockInvoice } from './locks';

export type SettlementOutcome =
  /** This attempt already owns the Payment (event replay). */
  | { kind: 'replay'; payment: PaymentRow }
  /** A Payment was recorded. `manualReview` is true when the invoice was already marked PAID by hand. */
  | { kind: 'recorded'; payment: PaymentRow; manualReview: boolean }
  /** Nothing is owed on the invoice: this charge must be refunded. */
  | { kind: 'duplicate'; reason: DuplicateSettlementMarker['reason']; settledPaymentId: string | null }
  /** The attempt is linked to a different provider payment. */
  | { kind: 'conflict' };

/**
 * Decide what a settlement event means for the invoice. `createPayment` writes
 * the provider-specific Payment row and is only called when one is to be
 * recorded; the invoice's balance and status follow in the same transaction.
 */
export async function settleInvoiceOnce(
  tx: DbTx,
  input: {
    attemptId: string;
    invoiceId: string;
    gatewayPaymentId: string;
    /** What the client was charged in. */
    currency: string;
    createPayment: () => Promise<PaymentRow>;
  },
): Promise<SettlementOutcome> {
  await lockInvoice(tx, input.invoiceId);

  const own = await tx.payment.findFirst({ where: { attemptId: input.attemptId } });
  if (own) return own.gatewayPaymentId === input.gatewayPaymentId ? { kind: 'replay', payment: own } : { kind: 'conflict' };

  const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: input.invoiceId } });
  const { status } = invoice;
  // Someone has to decide about money that nothing was owed for.
  const askForReview = async () => {
    if (!invoice.organizationId) return;
    await publish(tx, invoice.organizationId, [
      {
        id: `review_${input.attemptId}`,
        notification: { type: 'paymentReview', href: `/app/invoices/${invoice.id}`, data: { number: invoice.number, client: invoice.client } },
      },
    ]);
  };
  if (status === 'VOID') {
    await askForReview();
    return { kind: 'duplicate', reason: 'invoice_void', settledPaymentId: null };
  }
  // The invoice was changed to another currency after this checkout started:
  // the amounts cannot be compared, so nothing on it is settled by this money.
  if (invoice.currency !== input.currency) {
    await askForReview();
    return { kind: 'duplicate', reason: 'currency_changed', settledPaymentId: null };
  }
  if (status === 'PAID') {
    const payments = await tx.payment.findMany({ where: { invoiceId: input.invoiceId } });
    // A payment recorded by hand, or one refunded in full, is no proof that the
    // client paid twice.
    const online = payments.find((payment) => payment.gatewayProvider && payment.refundedAmount < payment.paidAmount);
    if (online) {
      await askForReview();
      return { kind: 'duplicate', reason: 'invoice_already_settled', settledPaymentId: online.id };
    }
  }

  const payment = await input.createPayment();
  const settled = await refreshInvoiceBalance(tx, input.invoiceId, {
    event: { type: 'PAYMENT_RECORDED', amount: payment.paidAmount, method: payment.gatewayProvider },
  });
  // Paid by hand before, or more than was still owed.
  if (status === 'PAID' || overpaid(settled) > 0) await askForReview();
  return { kind: 'recorded', payment, manualReview: status === 'PAID' };
}

/**
 * PaymentAttemptStatus has no "duplicate" value and adding one needs a
 * migration. A duplicate provider settlement keeps the provider's truth
 * (attempt SETTLED, money captured) but creates no Payment row and carries
 * this marker in the attempt metadata so it can be found and refunded.
 */
export const DUPLICATE_SETTLEMENT_KEY = 'duplicateSettlement';
export const REVIEW_REQUIRED_KEY = 'reviewRequired';

export type DuplicateSettlementMarker = {
  reason: 'invoice_already_settled' | 'invoice_void' | 'currency_changed';
  refundRequired: boolean;
  settledPaymentId: string | null;
  providerEventId: string;
  providerPaymentId: string | null;
  detectedAt: string;
  refundedAt?: string;
};

export type ReviewRequiredMarker = {
  reason: 'gateway_payment_on_manually_paid_invoice';
  paymentId: string;
  providerEventId: string;
  detectedAt: string;
};

type MetadataRecord = Record<string, unknown>;

function asRecord(value: unknown): MetadataRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as MetadataRecord) : null;
}

export function getDuplicateSettlementMarker(metadata: unknown): DuplicateSettlementMarker | null {
  const marker = asRecord(asRecord(metadata)?.[DUPLICATE_SETTLEMENT_KEY]);
  return marker ? (marker as unknown as DuplicateSettlementMarker) : null;
}

export function getReviewRequiredMarker(metadata: unknown): ReviewRequiredMarker | null {
  const marker = asRecord(asRecord(metadata)?.[REVIEW_REQUIRED_KEY]);
  return marker ? (marker as unknown as ReviewRequiredMarker) : null;
}

/**
 * Attempt metadata is overwritten with the latest provider payload. Markers
 * are only ever written by this module: any marker key present in a provider
 * payload is dropped first, so an incoming payload cannot forge one, and the
 * real markers are carried across overwrites.
 */
export function buildAttemptMetadata(
  payload: MetadataRecord,
  markers: { duplicate: DuplicateSettlementMarker | null; review: ReviewRequiredMarker | null },
): MetadataRecord {
  const clean: MetadataRecord = { ...payload };
  delete clean[DUPLICATE_SETTLEMENT_KEY];
  delete clean[REVIEW_REQUIRED_KEY];
  if (markers.duplicate) clean[DUPLICATE_SETTLEMENT_KEY] = markers.duplicate;
  if (markers.review) clean[REVIEW_REQUIRED_KEY] = markers.review;
  return clean;
}
