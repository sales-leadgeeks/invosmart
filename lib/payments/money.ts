import { currencyDecimals } from '@/lib/money';

/**
 * Stripe amounts.
 *
 * Invoice amounts are integers in the app's minor unit (lib/money.ts), where
 * the rupiah has no decimals. Stripe differs for IDR: "Currencies are
 * two-decimal currencies unless otherwise specified", and only the documented
 * zero-decimal currencies are sent without multiplication. IDR is NOT one of
 * them: Rp150,000 is `15000000`. Stripe's own IDR limit confirms it:
 * "9,999,999,999.99 IDR (`999999999999`)".
 * https://docs.stripe.com/currencies
 *
 * ISK and UGX are documented as two-decimal for charges (the decimal part is
 * always 00), so they use the default x100 as well.
 *
 * This table is Stripe-specific. Midtrans only takes whole-rupiah IDR and
 * needs no conversion.
 */
export const STRIPE_ZERO_DECIMAL_CURRENCIES: ReadonlySet<string> = new Set([
  'BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA',
  'PYG', 'RWF', 'VND', 'VUV', 'XAF', 'XOF', 'XPF',
]);

/** Stripe units per app minor unit: 100 for IDR, 1 for USD and JPY. */
function stripeFactor(currency: string): number {
  const stripeDecimals = STRIPE_ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 0 : 2;
  return 10 ** (stripeDecimals - currencyDecimals(currency));
}

/** Invoice amount -> Stripe `unit_amount` / `amount`. */
export function toStripeAmount(amount: number, currency: string): number {
  return Math.round(amount * stripeFactor(currency));
}

/** Stripe `amount_total` / `amount_refunded` -> invoice amount. */
export function fromStripeAmount(amount: number, currency: string): number {
  return amount / stripeFactor(currency);
}

export function isSupportedPaymentCurrency(currency: string): boolean {
  return /^[A-Z]{3}$/.test(currency.toUpperCase());
}
