import { describe, expect, it } from 'vitest';

import {
  STRIPE_ZERO_DECIMAL_CURRENCIES,
  fromStripeAmount,
  isSupportedPaymentCurrency,
  toStripeAmount,
} from '@/lib/payments/money';

// Input is the app's own minor units (lib/money.ts): whole rupiah, yen and
// cents. Stripe uses its own factor per currency.
describe('Stripe minor units', () => {
  it('treats IDR as a two-decimal currency (Rp150,000 is 15000000)', () => {
    expect(toStripeAmount(150_000, 'IDR')).toBe(15_000_000);
    expect(toStripeAmount(150_000, 'idr')).toBe(15_000_000);
    expect(fromStripeAmount(15_000_000, 'IDR')).toBe(150_000);
  });

  it('keeps Stripe zero-decimal currencies unchanged', () => {
    expect(toStripeAmount(500, 'JPY')).toBe(500);
    expect(fromStripeAmount(500, 'JPY')).toBe(500);
    // The app keeps two decimals for won; Stripe has none.
    expect(toStripeAmount(100_000, 'krw')).toBe(1000);
    expect(fromStripeAmount(1000, 'KRW')).toBe(100_000);
    expect(STRIPE_ZERO_DECIMAL_CURRENCIES.has('IDR')).toBe(false);
  });

  it('passes the cents of two-decimal currencies through', () => {
    expect(toStripeAmount(1250, 'USD')).toBe(1250);
    expect(fromStripeAmount(1250, 'USD')).toBe(1250);
  });

  it('uses the default two-decimal factor for ISK and UGX, as documented by Stripe', () => {
    expect(toStripeAmount(500, 'ISK')).toBe(500);
    expect(toStripeAmount(500, 'UGX')).toBe(500);
  });

  it('recognizes ISO-style three-letter currency codes', () => {
    expect(isSupportedPaymentCurrency('usd')).toBe(true);
    expect(isSupportedPaymentCurrency('US')).toBe(false);
  });
});
