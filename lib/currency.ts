export const SUPPORTED_CURRENCIES = [
  { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah', locale: 'id-ID', decimals: 0 },
  { code: 'USD', symbol: '$', name: 'US Dollar', locale: 'en-US', decimals: 2 },
  { code: 'EUR', symbol: '€', name: 'Euro', locale: 'de-DE', decimals: 2 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', locale: 'en-SG', decimals: 2 },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', locale: 'ms-MY', decimals: 2 },
  { code: 'GBP', symbol: '£', name: 'British Pound', locale: 'en-GB', decimals: 2 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', locale: 'en-AU', decimals: 2 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', locale: 'ja-JP', decimals: 0 },
];

export const DEFAULT_CURRENCY = 'IDR';

const findCurrency = (code: string) => SUPPORTED_CURRENCIES.find((entry) => entry.code === code);

/**
 * Formats an amount with the symbol from the table above: Intl prints SGD and
 * AUD as a bare "$" in their home locales and the yen as a full-width sign the
 * PDF fonts cannot encode. A code outside the table keeps its ISO code, so it
 * is never shown as another currency.
 */
export function formatCurrency(amount: number, currency = DEFAULT_CURRENCY): string {
  const code = currency.trim().toUpperCase();
  const known = findCurrency(code);
  if (!known) {
    return `${code} ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;
  }

  return new Intl.NumberFormat(known.locale, {
    style: 'currency',
    currency: known.code,
    minimumFractionDigits: known.decimals,
    maximumFractionDigits: known.decimals,
  })
    .formatToParts(amount)
    .map((part) => (part.type === 'currency' ? known.symbol : part.value))
    .join('');
}

export function getCurrencySymbol(currency: string): string {
  return findCurrency(currency.trim().toUpperCase())?.symbol ?? '';
}
