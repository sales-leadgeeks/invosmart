import { NextResponse } from 'next/server';
import { z } from 'zod';

import { readJson, workspaceRoute } from '@/lib/api/workspace-route';
import { db, type PaymentAttemptRow } from '@/lib/db';
import { DomainError, notFoundError } from '@/lib/errors';
import { logger } from '@/lib/logger';

import { checkoutCurrencyError, findOrCreatePaymentAttempt, type CheckoutInvoice, type CheckoutProvider } from './checkout';
import { isInvoicePayable } from './lifecycle';

const CheckoutSchema = z.object({ invoiceId: z.string().min(1).max(64) });

type CheckoutRouteOptions = {
  provider: CheckoutProvider;
  isConfigured: () => boolean;
  /** Creates the checkout at the provider for a new attempt. */
  create: (input: { invoice: CheckoutInvoice; attempt: PaymentAttemptRow; actorUserId: string }) => Promise<PaymentAttemptRow>;
  toResponse: (attempt: PaymentAttemptRow) => Record<string, unknown>;
};

/** A member starts an online payment. An open attempt for the same balance is used again. */
export const checkoutRoute = ({ provider, isConfigured, create, toResponse }: CheckoutRouteOptions) =>
  workspaceRoute({ permission: 'write', bucket: 'payment-create', maxRequests: 30 }, async ({ request, scope, actor }) => {
    if (!isConfigured()) throw new DomainError('PAYMENT_NOT_CONFIGURED', `${provider} is not configured`, 503);
    const { invoiceId } = await readJson(request, CheckoutSchema);
    const invoice = await db.invoice.findFirst({ where: { id: invoiceId, ...scope } });
    if (!invoice) throw notFoundError('Invoice');
    if (invoice.status === 'PAID') throw new DomainError('INVOICE_ALREADY_PAID', 'Invoice is already paid', 409);
    if (!isInvoicePayable(invoice.status)) throw new DomainError('INVOICE_NOT_PAYABLE', 'Invoice is not payable', 409);
    const currencyError = checkoutCurrencyError(provider, invoice.currency);
    if (currencyError) throw new DomainError('PAYMENT_CURRENCY_UNSUPPORTED', currencyError, 422);

    const result = await findOrCreatePaymentAttempt({
      invoice,
      provider,
      requestedIdempotencyKey: request.headers.get('idempotency-key')?.trim() || null,
    });
    if (result.kind === 'idempotency_conflict') throw new DomainError('IDEMPOTENCY_CONFLICT', 'Idempotency key has already been used', 409);
    if (result.kind === 'existing') return NextResponse.json(toResponse(result.attempt));
    try {
      return NextResponse.json(toResponse(await create({ invoice, attempt: result.attempt, actorUserId: actor.userId })));
    } catch (error) {
      logger.error('Checkout could not be created', { provider, invoiceId, error });
      throw new DomainError('PAYMENT_PROVIDER_FAILED', 'The payment provider did not start the payment', 502);
    }
  });

export const attemptFields = ({ id, providerOrderId, status, expiresAt }: PaymentAttemptRow) => ({
  attemptId: id,
  orderId: providerOrderId,
  status,
  expiresAt: expiresAt?.toISOString() ?? null,
});
