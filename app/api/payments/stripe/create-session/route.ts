import { appUrl } from '@/lib/app-url';
import { createStripeCheckout } from '@/lib/payments/checkout';
import { PAYMENT_PROVIDERS } from '@/lib/payments/lifecycle';
import { attemptFields, checkoutRoute } from '@/lib/payments/start-checkout';
import { isStripeConfigured } from '@/lib/payments/stripe';

export const POST = checkoutRoute({
  provider: PAYMENT_PROVIDERS.STRIPE,
  isConfigured: () => isStripeConfigured,
  create: (input) =>
    createStripeCheckout({
      ...input,
      successUrl: appUrl(`/app/invoices/${input.invoice.id}?payment=success`),
      cancelUrl: appUrl(`/app/invoices/${input.invoice.id}?payment=cancelled`),
    }),
  toResponse: (attempt) => ({ ...attemptFields(attempt), sessionId: attempt.providerSessionId, url: attempt.checkoutUrl }),
});
