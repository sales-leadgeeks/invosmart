/**
 * Money is an integer in the currency's minor unit everywhere inside the app:
 * database, session API, components. USD 10.50 is 1050. The rupiah and the yen
 * have no minor unit in use, so Rp 150.000 is 150000 (ADR 017).
 *
 * Major-unit numbers exist only at the edges and are converted here: /api/v1,
 * CSV/XLSX files, AI output and what a person types. Stripe has its own
 * convention for IDR; see lib/payments/money.ts.
 */
export type CurrencyInfo = { code: string; symbol: string; name: string; locale: string; decimals: number };

export const SUPPORTED_CURRENCIES: readonly CurrencyInfo[] = [
  { code: "IDR", symbol: "Rp", name: "Indonesian Rupiah", locale: "id-ID", decimals: 0 },
  { code: "USD", symbol: "$", name: "US Dollar", locale: "en-US", decimals: 2 },
  { code: "EUR", symbol: "€", name: "Euro", locale: "de-DE", decimals: 2 },
  { code: "SGD", symbol: "S$", name: "Singapore Dollar", locale: "en-SG", decimals: 2 },
  { code: "MYR", symbol: "RM", name: "Malaysian Ringgit", locale: "ms-MY", decimals: 2 },
  { code: "GBP", symbol: "£", name: "British Pound", locale: "en-GB", decimals: 2 },
  { code: "AUD", symbol: "A$", name: "Australian Dollar", locale: "en-AU", decimals: 2 },
  { code: "JPY", symbol: "¥", name: "Japanese Yen", locale: "ja-JP", decimals: 0 },
];

export const DEFAULT_CURRENCY = "IDR";

/** Rp 999 trillion / USD 9.9 trillion: far above any invoice, far below 2^53. */
export const MAX_MONEY = 999_999_999_999_999;

export const normalizeCurrencyCode = (currency: string | null | undefined): string =>
  currency?.trim().toUpperCase() || DEFAULT_CURRENCY;

const findCurrency = (currency: string) => {
  const code = normalizeCurrencyCode(currency);
  return SUPPORTED_CURRENCIES.find((entry) => entry.code === code);
};

export const isSupportedCurrency = (currency: string): boolean => findCurrency(currency) !== undefined;

/** Must match money_factor() in the money_minor_units migration. */
export const currencyDecimals = (currency: string): number => findCurrency(currency)?.decimals ?? 2;

const factorOf = (currency: string) => 10 ** currencyDecimals(currency);

/** True when `amount` (major units) needs no more decimals than the currency has. */
export const fitsCurrency = (amount: number, currency: string): boolean => {
  const scaled = amount * factorOf(currency);
  return Number.isFinite(scaled) && Math.abs(scaled - Math.round(scaled)) < 1e-6 * Math.max(1, Math.abs(scaled) * 1e-6);
};

export const toMinorUnits = (amount: number, currency: string): number => Math.round(amount * factorOf(currency));

export const toMajorUnits = (minor: number, currency: string): number => minor / factorOf(currency);

/**
 * Prints an amount with the symbol from the table above: Intl prints SGD and
 * AUD as a bare "$" in their home locales and the yen as a full-width sign the
 * PDF fonts cannot encode. A code outside the table keeps its ISO code, so it
 * is never shown as another currency.
 */
export function formatMoney(minor: number, currency: string = DEFAULT_CURRENCY): string {
  const code = normalizeCurrencyCode(currency);
  const amount = toMajorUnits(minor, code);
  const known = findCurrency(code);
  if (!known) {
    return `${code} ${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;
  }

  return new Intl.NumberFormat(known.locale, {
    style: "currency",
    currency: known.code,
    minimumFractionDigits: known.decimals,
    maximumFractionDigits: known.decimals,
  })
    .formatToParts(amount)
    .map((part) => (part.type === "currency" ? known.symbol : part.value))
    .join("");
}

export const getCurrencySymbol = (currency: string): string => findCurrency(currency)?.symbol ?? "";

/** An editable text for an amount: "1050" USD becomes "10.50", rupiah stays "150000". */
export const toMoneyInput = (minor: number, currency: string): string =>
  toMajorUnits(minor, currency).toFixed(currencyDecimals(currency));

/**
 * Reads what a person typed or pasted: "10.50", "10,50", "1.500.000",
 * "1,234.56", "Rp 1.500.000". Returns minor units, or null when the text is
 * not an amount or has more decimals than the currency. A single separator
 * followed by exactly three digits groups thousands ("1.500" is 1500), which is
 * how both Indonesian and English write it.
 */
export const parseMoneyInput = (text: string, currency: string): number | null => {
  const symbol = getCurrencySymbol(currency);
  let value = text.trim();
  if (symbol && value.startsWith(symbol)) value = value.slice(symbol.length);
  value = value.replace(/[\s\u00a0\u202f]/g, "");
  if (!/^\d[\d.,]*$/.test(value)) return null;

  const separators = value.match(/[.,]/g) ?? [];
  const last = separators.at(-1);
  let whole = value;
  let fraction = "";
  if (last) {
    const index = value.lastIndexOf(last);
    const tail = value.slice(index + 1);
    const repeated = separators.filter((separator) => separator === last).length > 1;
    const mixed = separators.some((separator) => separator !== last);
    const isDecimal = !repeated && (mixed || tail.length !== 3);
    if (isDecimal) {
      whole = value.slice(0, index);
      fraction = tail;
      if (whole.includes(last)) return null;
    }
  }
  const groups = whole.split(/[.,]/);
  if (groups.length > 1 && (groups[0].length > 3 || groups.slice(1).some((group) => group.length !== 3))) return null;

  const decimals = currencyDecimals(currency);
  const significant = fraction.replace(/0+$/, "");
  if (significant.length > decimals) return null;
  const minor = Number(groups.join("") + significant.padEnd(decimals, "0"));
  return Number.isSafeInteger(minor) && minor <= MAX_MONEY ? minor : null;
};

/** An amount per currency. Amounts in different currencies are never added. */
export type MoneyTotal = { currency: string; amount: number };

/** Sums per currency, largest first, the default currency before the others on a tie. */
export const sumByCurrency = (entries: Iterable<MoneyTotal>): MoneyTotal[] => {
  const totals = new Map<string, number>();
  for (const { currency, amount } of entries) {
    const code = normalizeCurrencyCode(currency);
    totals.set(code, (totals.get(code) ?? 0) + amount);
  }
  return sortCurrencyTotals([...totals].map(([currency, amount]) => ({ currency, amount })));
};

export const sortCurrencyTotals = <T extends { currency: string }>(totals: T[]): T[] =>
  [...totals].sort((left, right) => {
    const rank = (code: string) => (code === DEFAULT_CURRENCY ? 0 : 1);
    return rank(left.currency) - rank(right.currency) || left.currency.localeCompare(right.currency);
  });
