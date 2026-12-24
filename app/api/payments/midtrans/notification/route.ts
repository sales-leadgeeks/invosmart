import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { logAuditEvent, AuditAction, AuditEntity } from '@/lib/audit/auditLogger';
import {
  PAYMENT_ATTEMPT_STATUS,
  PAYMENT_PROVIDERS,
  calculateRefundedAmount,
  createMidtransEventId,
  createPaymentAttemptId,
  decidePaymentTransition,
  eventTypeForStatus,
  isUniqueConstraintError,
  mapMidtransStatus,
  midtransRefundedTotal,
  parseMidtransTime,
  verifyAmountAndCurrency,
  verifyMidtransSignature,
} from '@/lib/payments/lifecycle';
import {
  buildAttemptMetadata,
  getDuplicateSettlementMarker,
  getReviewRequiredMarker,
  settleInvoiceOnce,
  type DuplicateSettlementMarker,
  type ReviewRequiredMarker,
} from '@/lib/payments/settlement';
import { lockInvoice, lockPaymentAttempt } from '@/lib/payments/locks';
import { refreshInvoiceBalance } from '@/lib/invoices/ledger';
import { isChargeback, reportChargeback } from '@/lib/payments/chargebacks';
import { logger } from '@/lib/logger';

type NotificationPayload = Record<string, unknown>;

const toJsonValue = (value: NotificationPayload) => JSON.parse(JSON.stringify(value));

class PaymentLifecycleError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'PaymentLifecycleError';
  }
}

function getLegacyInvoiceId(orderId: string): string {
  // Older InvoSmart order IDs were `${invoiceId}-${timestamp}`. New IDs are
  // looked up by PaymentAttempt and never parse an untrusted order ID.
  const separator = orderId.lastIndexOf('-');
  return separator > 0 ? orderId.slice(0, separator) : orderId;
}

export async function POST(request: Request) {
  try {
    let notification: NotificationPayload;
    try {
      notification = await request.json() as NotificationPayload;
    } catch {
      return NextResponse.json({ error: 'Invalid notification payload' }, { status: 400 });
    }

    const orderId = notification.order_id;
    const statusCode = notification.status_code;
    const grossAmount = notification.gross_amount;
    const signature = notification.signature_key;
    const serverKey = process.env.MIDTRANS_SERVER_KEY || '';
    if (
      typeof orderId !== 'string' ||
      !orderId ||
      statusCode === undefined ||
      grossAmount === undefined ||
      typeof signature !== 'string'
    ) {
      return NextResponse.json({ error: 'Invalid notification payload' }, { status: 400 });
    }

    if (!verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      signature,
      serverKey,
    })) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 403 });
    }

    const nextStatus = mapMidtransStatus({
      transactionStatus: notification.transaction_status,
      fraudStatus: notification.fraud_status,
    });
    if (isChargeback(notification.transaction_status)) {
      await reportChargeback(db, PAYMENT_PROVIDERS.MIDTRANS, { providerOrderId: orderId }, String(notification.transaction_id));
      return NextResponse.json({ received: true, review: true }, { status: 200 });
    }
    // The signature covers status_code but not transaction_status, and only 200
    // means that the money moved.
    if (!nextStatus || (nextStatus === PAYMENT_ATTEMPT_STATUS.SETTLED && String(statusCode) !== '200')) {
      // Signature and order validation succeeded; unknown provider statuses
      // are acknowledged so Midtrans does not retry an event we cannot apply.
      return NextResponse.json({ received: true, ignored: true }, { status: 200 });
    }

    const providerPaymentId = notification.transaction_id;
    if (typeof providerPaymentId !== 'string' || !providerPaymentId) {
      return NextResponse.json({ error: 'Missing provider event id' }, { status: 400 });
    }
    const providerEventId = createMidtransEventId(notification);

    let attempt = await db.paymentAttempt.findFirst({
      where: {
        provider: PAYMENT_PROVIDERS.MIDTRANS,
        providerOrderId: orderId,
      },
      include: { invoice: true },
    });

    if (!attempt) {
      // Keep pre-attempt integrations operational. New checkouts always use
      // the attempt branch above; this fallback is only for old order IDs.
      const invoiceId = getLegacyInvoiceId(orderId);
      const invoice = await db.invoice.findUnique({ where: { id: invoiceId } });
      if (!invoice) {
        return NextResponse.json({ error: 'Payment attempt not found' }, { status: 404 });
      }
      try {
        attempt = await db.paymentAttempt.create({
          data: {
            id: createPaymentAttemptId(),
            invoiceId: invoice.id,
            provider: PAYMENT_PROVIDERS.MIDTRANS,
            idempotencyKey: `legacy:${orderId}`,
            providerOrderId: orderId,
            amount: invoice.total,
            currency: invoice.currency.toUpperCase(),
            status: PAYMENT_ATTEMPT_STATUS.PENDING,
            metadata: { source: 'legacy_midtrans_notification' },
          },
          include: { invoice: true },
        });
      } catch (error) {
        if (!isUniqueConstraintError(error)) throw error;
        attempt = await db.paymentAttempt.findFirst({
          where: {
            provider: PAYMENT_PROVIDERS.MIDTRANS,
            providerOrderId: orderId,
          },
          include: { invoice: true },
        });
      }
    }

    if (!attempt?.invoice) {
      return NextResponse.json({ error: 'Payment attempt not found' }, { status: 404 });
    }

    const amountCheck = verifyAmountAndCurrency({
      expectedAmount: attempt.amount,
      expectedCurrency: attempt.currency,
      actualAmount: grossAmount,
      // Midtrans does not always include currency for IDR notifications. The
      // amount is still verified against the attempt's immutable currency.
      actualCurrency: notification.currency || attempt.currency,
    });
    if (!amountCheck.ok) {
      return NextResponse.json({ error: amountCheck.reason }, { status: 400 });
    }

    let result: {
      duplicate: boolean;
      ignored: boolean;
      paymentId?: string;
      invoiceId: string;
      userId: string;
      organizationId: string | null;
      status: string;
      duplicateSettlement?: { marker: DuplicateSettlementMarker; firstDetection: boolean };
      manualReview?: ReviewRequiredMarker;
      refunded: boolean;
    };

    try {
      result = await db.$transaction(async (tx) => {
        // Serialise events of the same attempt, then read its fresh status.
        await lockPaymentAttempt(tx, attempt!.id);
        const txAttempt = await tx.paymentAttempt.findUnique({
          where: { id: attempt!.id },
          include: { invoice: true },
        });
        if (!txAttempt?.invoice) {
          throw new PaymentLifecycleError(404, 'Payment attempt not found');
        }

        const existingEvent = await tx.paymentEvent.findFirst({
          where: {
            provider: PAYMENT_PROVIDERS.MIDTRANS,
            providerEventId,
          },
          select: { id: true },
        });
        if (existingEvent) {
          return {
            duplicate: true,
            ignored: false,
            invoiceId: txAttempt.invoiceId,
            userId: txAttempt.invoice.userId,
            organizationId: txAttempt.invoice.organizationId,
            status: txAttempt.status,
            refunded: false,
          };
        }

        // A card payment can be cancelled between capture and settlement: the
        // client is never charged, so what was recorded is taken back in full.
        const reversed = nextStatus === PAYMENT_ATTEMPT_STATUS.CANCELLED
          && txAttempt.status === PAYMENT_ATTEMPT_STATUS.SETTLED
          && txAttempt.providerPaymentId === providerPaymentId;
        const status = reversed ? PAYMENT_ATTEMPT_STATUS.REFUNDED : nextStatus;
        const isRefund = status === PAYMENT_ATTEMPT_STATUS.REFUNDED;
        const fullRefund = reversed || String(notification.transaction_status).toLowerCase() === 'refund';
        const decision = decidePaymentTransition(txAttempt.status, status);
        if (decision === 'invalid') {
          throw new PaymentLifecycleError(409, 'Invalid payment status transition');
        }

        const event = await tx.paymentEvent.create({
          data: {
            attemptId: txAttempt.id,
            provider: PAYMENT_PROVIDERS.MIDTRANS,
            providerEventId,
            eventType: eventTypeForStatus(status),
            status,
            amount: amountCheck.amount,
            currency: amountCheck.currency,
            payload: toJsonValue(notification),
          },
        });
        void event;

        let paymentId: string | undefined;
        const isSettlement = status === PAYMENT_ATTEMPT_STATUS.SETTLED && decision !== 'ignore';
        const settledAt = parseMidtransTime(notification.settlement_time) ?? parseMidtransTime(notification.transaction_time) ?? new Date();
        const previousMarker = getDuplicateSettlementMarker(txAttempt.metadata);
        const previousReview = getReviewRequiredMarker(txAttempt.metadata);
        let marker = previousMarker;
        let review = previousReview;
        let replayPayment: { id: string } | null = null;

        if (isSettlement && !previousMarker) {
          const outcome = await settleInvoiceOnce(tx, {
            attemptId: txAttempt.id,
            invoiceId: txAttempt.invoiceId,
            gatewayPaymentId: providerPaymentId,
            currency: txAttempt.currency,
            createPayment: () => tx.payment.create({
              data: {
                invoiceId: txAttempt.invoiceId,
                attemptId: txAttempt.id,
                paidAmount: txAttempt.amount,
                refundedAmount: 0,
                paidCurrency: txAttempt.currency,
                paidAt: settledAt,
                method: typeof notification.payment_type === 'string' ? notification.payment_type : 'midtrans',
                gatewayProvider: PAYMENT_PROVIDERS.MIDTRANS,
                gatewayPaymentId: providerPaymentId,
                gatewayStatus: String(notification.transaction_status),
                gatewayMetadata: toJsonValue(notification),
              },
            }),
          });
          if (outcome.kind === 'conflict') {
            throw new PaymentLifecycleError(409, 'Payment attempt is linked to another provider payment');
          }
          if (outcome.kind === 'replay') {
            replayPayment = outcome.payment;
          } else if (outcome.kind === 'recorded') {
            paymentId = outcome.payment.id;
            if (outcome.manualReview) {
              // Marked paid by hand before the money arrived. Record the gateway
              // payment, but flag it: the client may have paid twice.
              review = {
                reason: 'gateway_payment_on_manually_paid_invoice',
                paymentId: outcome.payment.id,
                providerEventId,
                detectedAt: new Date().toISOString(),
              };
            }
          } else {
            marker = {
              reason: outcome.reason,
              refundRequired: true,
              settledPaymentId: outcome.settledPaymentId,
              providerEventId,
              providerPaymentId,
              detectedAt: new Date().toISOString(),
            };
          }
        }

        if (marker && isRefund && fullRefund) {
          // The duplicate charge has been refunded at the provider.
          marker = { ...marker, refundRequired: false, refundedAt: new Date().toISOString() };
        }

        if (decision === 'apply' || marker !== previousMarker || review !== previousReview) {
          await tx.paymentAttempt.update({
            where: { id: txAttempt.id },
            data: {
              ...(decision === 'apply' ? { status, providerPaymentId } : {}),
              metadata: toJsonValue(buildAttemptMetadata(notification, { duplicate: marker, review })),
            },
          });
        }

        if (replayPayment) {
          paymentId = replayPayment.id;
        }

        // A refund of a duplicate settlement has no Payment row and must not
        // touch the invoice: the invoice is still paid by the winning payment.
        if (isRefund && !previousMarker) {
          await lockInvoice(tx, txAttempt.invoiceId);
          const payment = await tx.payment.findFirst({ where: { attemptId: txAttempt.id } });
          if (!payment) {
            throw new PaymentLifecycleError(409, 'Refund received before settlement');
          }
          const refundedAmount = calculateRefundedAmount({
            paidAmount: payment.paidAmount,
            currentRefundedAmount: payment.refundedAmount,
            fullRefund,
            cumulativeRefundedAmount: midtransRefundedTotal(notification),
          });
          paymentId = payment.id;
          await tx.payment.update({
            where: { id: payment.id },
            data: {
              refundedAmount,
              gatewayStatus: String(notification.transaction_status),
              gatewayMetadata: toJsonValue(notification),
            },
          });
          const refunded = refundedAmount - payment.refundedAmount;
          await refreshInvoiceBalance(tx, txAttempt.invoiceId, refunded > 0 ? { event: { type: 'REFUNDED', amount: refunded } } : {});
        }

        return {
          duplicate: false,
          ignored: decision === 'ignore',
          paymentId,
          invoiceId: txAttempt.invoiceId,
          userId: txAttempt.invoice.userId,
          organizationId: txAttempt.invoice.organizationId,
          status: decision === 'apply' ? status : txAttempt.status,
          refunded: isRefund,
          duplicateSettlement: marker ? { marker, firstDetection: !previousMarker } : undefined,
          manualReview: review && !previousReview ? review : undefined,
        };
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const existingEvent = await db.paymentEvent.findFirst({
          where: { provider: PAYMENT_PROVIDERS.MIDTRANS, providerEventId },
          select: { id: true },
        });
        if (existingEvent) {
          return NextResponse.json({ received: true, duplicate: true }, { status: 200 });
        }
      }
      throw error;
    }

    if (result.paymentId && !result.duplicate) {
      void logAuditEvent({
        tenantId: result.organizationId,
        userId: result.userId,
        action: AuditAction.INVOICE_UPDATE,
        entity: AuditEntity.INVOICE,
        entityId: result.invoiceId,
        details: {
          paymentId: result.paymentId,
          gateway: PAYMENT_PROVIDERS.MIDTRANS,
          event: result.refunded ? 'PAYMENT_REFUNDED' : 'PAYMENT_RECEIVED',
          status: result.status,
        },
      });
    }

    if (result.duplicateSettlement?.firstDetection) {
      const { marker } = result.duplicateSettlement;
      logger.error('Duplicate settlement: no payment was created, manual refund required', {
        provider: 'midtrans',
        providerPaymentId,
        orderId,
        invoiceId: result.invoiceId,
      });
      void logAuditEvent({
        tenantId: result.organizationId,
        userId: result.userId,
        action: AuditAction.INVOICE_UPDATE,
        entity: AuditEntity.INVOICE,
        entityId: result.invoiceId,
        details: {
          gateway: PAYMENT_PROVIDERS.MIDTRANS,
          event: 'DUPLICATE_PAYMENT_REFUND_REQUIRED',
          attemptId: attempt.id,
          providerPaymentId,
          amount: amountCheck.amount,
          currency: amountCheck.currency,
          settledPaymentId: marker.settledPaymentId,
        },
      });
    }

    if (result.manualReview) {
      logger.warn('Payment recorded for an invoice already marked paid by hand, review required', {
        provider: 'midtrans',
        providerPaymentId,
        invoiceId: result.invoiceId,
      });
      void logAuditEvent({
        tenantId: result.organizationId,
        userId: result.userId,
        action: AuditAction.INVOICE_UPDATE,
        entity: AuditEntity.INVOICE,
        entityId: result.invoiceId,
        details: {
          gateway: PAYMENT_PROVIDERS.MIDTRANS,
          event: 'GATEWAY_PAYMENT_ON_MANUALLY_PAID_INVOICE',
          attemptId: attempt.id,
          paymentId: result.manualReview.paymentId,
          providerPaymentId,
        },
      });
    }

    return NextResponse.json({
      received: true,
      duplicate: result.duplicate,
      ignored: result.ignored,
      status: result.status,
      ...(result.manualReview ? { reviewRequired: true } : {}),
      ...(result.duplicateSettlement
        ? { duplicatePayment: true, refundRequired: result.duplicateSettlement.marker.refundRequired }
        : {}),
    }, { status: 200 });
  } catch (error) {
    if (error instanceof PaymentLifecycleError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    logger.error('Midtrans notification failed', { error });
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
