import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbTx, PaymentRow } from '@/lib/db';
import { buildAttemptMetadata, settleInvoiceOnce } from '@/lib/payments/settlement';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('@/lib/invoices/ledger', () => ({ refreshInvoiceBalance: refresh, overpaid: () => 0 }));

const payment = (overrides: Partial<PaymentRow> = {}) =>
  ({ id: 'payment-own', attemptId: 'attempt-1', gatewayProvider: 'stripe', gatewayPaymentId: 'gw-1', paidAmount: 100, refundedAmount: 0, ...overrides }) as PaymentRow;

/** `payments` are the committed rows; the settling attempt is attempt-1. */
function fakeTx(status: string, payments: PaymentRow[] = []) {
  const order: string[] = [];
  const step = <T,>(name: string, value: T) => vi.fn(async () => {
    order.push(name);
    return value;
  });
  return {
    order,
    $queryRaw: step('lock', []),
    invoice: { findUniqueOrThrow: step('status', { status, currency: 'IDR' }) },
    payment: {
      findFirst: step('own', payments.find((row) => row.attemptId === 'attempt-1') ?? null),
      findMany: step('payments', payments),
    },
  };
}

const settle = (tx: ReturnType<typeof fakeTx>, createPayment: () => Promise<PaymentRow>) =>
  settleInvoiceOnce(tx as unknown as DbTx, { attemptId: 'attempt-1', invoiceId: 'invoice-1', gatewayPaymentId: 'gw-1', currency: 'IDR', createPayment });

describe('settleInvoiceOnce', () => {
  beforeEach(() => vi.clearAllMocks());

  it('records the Payment and refreshes the balance of an open invoice', async () => {
    const tx = fakeTx('SENT');
    const create = vi.fn(async () => payment());

    expect(await settle(tx, create)).toEqual({ kind: 'recorded', payment: payment(), manualReview: false });
    expect(refresh).toHaveBeenCalledWith(tx, 'invoice-1', {
      event: { type: 'PAYMENT_RECORDED', amount: payment().paidAmount, method: payment().gatewayProvider },
    });
  });

  it('locks the invoice before it reads anything a concurrent settlement could change', async () => {
    const tx = fakeTx('PAID', [payment({ id: 'other', attemptId: 'attempt-2' })]);
    await settle(tx, vi.fn());
    expect(tx.order).toEqual(['lock', 'own', 'status', 'payments']);
  });

  it('records a second payment on an invoice that is only partly paid', async () => {
    const tx = fakeTx('SENT', [payment({ id: 'part', attemptId: null, gatewayProvider: null, paidAmount: 40 })]);
    const create = vi.fn(async () => payment());
    expect(await settle(tx, create)).toMatchObject({ kind: 'recorded', manualReview: false });
  });

  it('a Payment of this same attempt and gateway id is a replay, not a duplicate', async () => {
    const create = vi.fn();
    expect(await settle(fakeTx('PAID', [payment()]), create)).toEqual({ kind: 'replay', payment: payment() });
    expect(create).not.toHaveBeenCalled();
  });

  it('a Payment of this attempt with a different gateway id is a conflict', async () => {
    expect(await settle(fakeTx('PAID', [payment({ gatewayPaymentId: 'other' })]), vi.fn())).toEqual({ kind: 'conflict' });
  });

  it('an online Payment of another attempt makes the settlement a duplicate, also when partly refunded', async () => {
    const winner = payment({ id: 'payment-winner', attemptId: 'attempt-2', gatewayPaymentId: 'gw-2', refundedAmount: 40 });
    const create = vi.fn();
    expect(await settle(fakeTx('PAID', [winner]), create)).toEqual({ kind: 'duplicate', reason: 'invoice_already_settled', settledPaymentId: 'payment-winner' });
    expect(create).not.toHaveBeenCalled();
  });

  it('money for a void invoice has to go back', async () => {
    const create = vi.fn();
    expect(await settle(fakeTx('VOID'), create)).toEqual({ kind: 'duplicate', reason: 'invoice_void', settledPaymentId: null });
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ['marked paid by hand', payment({ id: 'manual', attemptId: null, gatewayProvider: null, gatewayPaymentId: null })],
    ['paid by a payment that was refunded in full', payment({ id: 'old', attemptId: 'attempt-2', refundedAmount: 100 })],
  ])('an invoice %s is recorded and flagged for manual review', async (_name, existing) => {
    const create = vi.fn(async () => payment());
    expect(await settle(fakeTx('PAID', [existing]), create)).toEqual({ kind: 'recorded', payment: payment(), manualReview: true });
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe('buildAttemptMetadata', () => {
  it('drops marker keys from the provider payload and carries only real markers', () => {
    const forged = { refundRequired: true };
    expect(buildAttemptMetadata(
      { id: 'cs_1', duplicateSettlement: forged, reviewRequired: forged },
      { duplicate: null, review: null },
    )).toEqual({ id: 'cs_1' });

    const real = {
      reason: 'invoice_already_settled' as const,
      refundRequired: true,
      settledPaymentId: 'p1',
      providerEventId: 'e1',
      providerPaymentId: 'pi_1',
      detectedAt: '2026-10-01T00:00:00.000Z',
    };
    expect(buildAttemptMetadata({ id: 'cs_1', duplicateSettlement: forged }, { duplicate: real, review: null }))
      .toEqual({ id: 'cs_1', duplicateSettlement: real });
  });
});
