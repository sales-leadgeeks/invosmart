import { NextResponse } from 'next/server';
import { z } from 'zod';

import { readJson, workspaceRoute } from '@/lib/api/workspace-route';
import { db, type PaymentAttemptRow } from '@/lib/db';
import { DomainError, notFoundError } from '@/lib/errors';
import { logger } from '@/lib/logger';

import { checkoutCurrencyError, findOrCreatePaymentAttempt, isCheckoutAvailable, type CheckoutInvoice, type CheckoutProvider } from './checkout';
import { isInvoicePayable } from './lifecycle';

/** Stripe takes 255 characters, with our prefix. */
const MAX_KEY_LENGTH = 128;

const CheckoutSchema = z.object({ invoiceId: z.string().min(1).max(64) });

type CheckoutRouteOptions = {
  provider: CheckoutProvider;
  /** Creates the checkout at the provider for a new attempt. */
  create: (input: { invoice: CheckoutInvoice; attempt: PaymentAttemptRow; actorUserId: string }) => Promise<PaymentAttemptRow>;
  toResponse: (attempt: PaymentAttemptRow) => Record<string, unknown>;
};

/** A member starts an online payment. An open attempt for the same balance is used again. */
export const checkoutRoute = ({ provider, create, toResponse }: CheckoutRouteOptions) =>
  workspaceRoute({ permission: 'write', bucket: 'payment-create', maxRequests: 30 }, async ({ request, scope, actor }) => {
    if (!isCheckoutAvailable(provider, actor.organizationId)) throw new DomainError('PAYMENT_NOT_CONFIGURED', `${provider} is not set up for this workspace`, 503);
    const { invoiceId } = await readJson(request, CheckoutSchema);
    const invoice = await db.invoice.findFirst({ where: { id: invoiceId, ...scope } });
    if (!invoice) throw notFoundError('Invoice');
    if (invoice.status === 'PAID') throw new DomainError('INVOICE_ALREADY_PAID', 'Invoice is already paid', 409);
    if (!isInvoicePayable(invoice.status)) throw new DomainError('INVOICE_NOT_PAYABLE', 'Invoice is not payable', 409);
    const currencyError = checkoutCurrencyError(provider, invoice.currency);
    if (currencyError) throw new DomainError('PAYMENT_CURRENCY_UNSUPPORTED', currencyError, 422);

    const key = request.headers.get('idempotency-key')?.trim();
    if (key && key.length > MAX_KEY_LENGTH) throw new DomainError('INVALID_REQUEST', `Idempotency-Key must be ${MAX_KEY_LENGTH} characters or less`, 400);

    const result = await findOrCreatePaymentAttempt({
      invoice,
      provider,
      // Keys are unique per provider across all workspaces: the invoice keeps two
      // workspaces, and the keys of the share page, apart.
      requestedIdempotencyKey: key ? `app:${invoice.id}:${key}` : null,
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
