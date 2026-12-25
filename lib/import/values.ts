import { parseCalendarDate, type CalendarDate } from "@/lib/dates";
import { currencyDecimals, getCurrencySymbol, MAX_MONEY } from "@/lib/money";

/** How the file writes numbers: "comma" is 1.500.000,50 and "point" is 1,500,000.50. The person chooses; it is never guessed per cell. */
export const NUMBER_FORMATS = ["comma", "point"] as const;
export type NumberFormat = (typeof NUMBER_FORMATS)[number];

/** Order of day and month. A date that starts with the year is always read as year, month, day. */
export const DATE_FORMATS = ["dmy", "mdy"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

/** An exact decimal: digits / 10^scale. */
type Decimal = { digits: bigint; scale: number };

const PATTERNS: Record<NumberFormat, RegExp> = {
  comma: /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$/,
  point: /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/,
};

export const parseDecimal = (text: string, format: NumberFormat): Decimal | null => {
  const match = PATTERNS[format].exec(text.replace(/[\s\u00a0\u202f]/g, ""));
  if (!match || match[0].length > 30) return null;
  const fraction = (match[2] ?? "").replace(/0+$/, "");
  return { digits: BigInt(match[1].replace(/[.,]/g, "") + fraction), scale: fraction.length };
};

const withoutCurrency = (text: string, currency: string): string => {
  const names = [currency, getCurrencySymbol(currency)].filter(Boolean).map((name) => name.replace(/[$.]/g, "\\$&"));
  return text.replace(new RegExp(`^(?:${names.join("|")})\\.?\\s*|\\s*(?:${names.join("|")})$`, "gi"), "");
};

/** Minor units, or null for anything that is not a plain, non-negative amount of this currency. */
export const parseAmount = (text: string, currency: string, format: NumberFormat): number | null => {
  const value = parseDecimal(withoutCurrency(text.trim(), currency), format);
  const decimals = currencyDecimals(currency);
  if (!value || value.scale > decimals) return null;
  const minor = value.digits * BigInt(10) ** BigInt(decimals - value.scale);
  return minor <= BigInt(MAX_MONEY) ? Number(minor) : null;
};

/** round(price x quantity), half up, for a quantity such as 1.5. */
export const multiply = (price: number, { digits, scale }: Decimal): number => {
  const divisor = BigInt(10) ** BigInt(scale);
  return Number((BigInt(price) * digits * BigInt(2) + divisor) / (divisor * BigInt(2)));
};

/** "11", "11%" or "2,5" to basis points. */
export const parseRate = (text: string, format: NumberFormat): number | null => {
  const value = parseDecimal(text.replace(/\s*%$/, ""), format);
  if (!value || value.scale > 2) return null;
  const bps = Number(value.digits * BigInt(10) ** BigInt(2 - value.scale));
  return bps <= 10_000 ? bps : null;
};

const TIME = /[ T]\d{1,2}[:.]\d{2}.*$/;

export const parseDate = (text: string, format: DateFormat): CalendarDate | null => {
  const parts = text.trim().replace(TIME, "").split(/[-/.]/);
  if (parts.length !== 3 || parts.some((part) => !/^\d{1,4}$/.test(part))) return null;
  const [year, month, day] = parts[0].length === 4 ? parts : format === "dmy" ? [parts[2], parts[1], parts[0]] : [parts[2], parts[0], parts[1]];
  if ((year.length !== 4 && year.length !== 2) || month.length > 2 || day.length > 2) return null;
  const date = `${year.padStart(4, "20")}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return parseCalendarDate(date) ? date : null;
};

/** The format that reads the most of `samples`; the first one when they do not decide it. */
const suggest = <Format>(formats: readonly Format[], samples: string[], reads: (sample: string, format: Format) => boolean): Format => {
  const score = (format: Format) => samples.filter((sample) => reads(sample, format)).length;
  return formats.reduce((best, format) => (score(format) > score(best) ? format : best));
};

export const suggestNumberFormat = (samples: string[]): NumberFormat =>
  suggest(NUMBER_FORMATS, samples, (sample, format) => parseDecimal(sample.replace(/^[^\d]+/, ""), format) !== null);

export const suggestDateFormat = (samples: string[]): DateFormat => suggest(DATE_FORMATS, samples, (sample, format) => parseDate(sample, format) !== null);
