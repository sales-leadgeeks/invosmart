import { createMidtransCheckout, isMidtransCheckoutConfigured } from '@/lib/payments/checkout';
import { PAYMENT_PROVIDERS } from '@/lib/payments/lifecycle';
import { attemptFields, checkoutRoute } from '@/lib/payments/start-checkout';

export const POST = checkoutRoute({
  provider: PAYMENT_PROVIDERS.MIDTRANS,
  isConfigured: () => isMidtransCheckoutConfigured(),
  create: createMidtransCheckout,
  toResponse: (attempt) => ({ ...attemptFields(attempt), token: attempt.providerToken, redirectUrl: attempt.checkoutUrl }),
});
