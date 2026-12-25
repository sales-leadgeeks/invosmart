import { INTL_LOCALES, type Locale } from "./core";

export const DEFAULT_DISPLAY_TIME_ZONE = "Asia/Jakarta";

type DateInput = Date | string | number | null | undefined;

const toDate = (value: DateInput): Date | null => {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/**
 * Dates and numbers in the reader's language and the workspace's time zone.
 * The zone is always explicit, so the server and the browser print the same
 * text. Money has its own formatter (lib/money.ts): it follows the currency.
 */
export const createFormatter = (locale: Locale, timeZone: string = DEFAULT_DISPLAY_TIME_ZONE) => {
  const tag = INTL_LOCALES[locale];
  const date = new Intl.DateTimeFormat(tag, { timeZone, day: "numeric", month: "short", year: "numeric" });
  const longDate = new Intl.DateTimeFormat(tag, { timeZone, dateStyle: "long" });
  const dateTime = new Intl.DateTimeFormat(tag, {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const month = new Intl.DateTimeFormat(tag, { timeZone, month: "short", year: "numeric" });
  const print = (formatter: Intl.DateTimeFormat) => (value: DateInput, empty = "–") => {
    const parsed = toDate(value);
    return parsed ? formatter.format(parsed) : empty;
  };
  const calendar = (parts: Intl.DateTimeFormatOptions) => print(new Intl.DateTimeFormat(tag, { timeZone: "UTC", ...parts }));
  const number = new Intl.NumberFormat(tag);
  const compact = new Intl.NumberFormat(tag, { notation: "compact", maximumFractionDigits: 1 });
  const percent = new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 2 });
  return {
    locale,
    timeZone,
    date: print(date),
    longDate: print(longDate),
    dateTime: print(dateTime),
    month: print(month),
    // These take a "YYYY-MM-DD" date, which has no time zone.
    calendarDate: calendar({ day: "numeric", month: "short", year: "numeric" }),
    calendarMonth: calendar({ month: "short", year: "numeric" }),
    dayMonth: calendar({ day: "numeric", month: "short" }),
    shortMonth: calendar({ month: "short" }),
    number: (value: number) => number.format(value),
    /** "1.5M", "1,5 jt": for chart axes. */
    compact: (value: number) => compact.format(value),
    /** 0.11 prints as "11%". */
    percent: (value: number) => percent.format(value),
  };
};

export type Formatter = ReturnType<typeof createFormatter>;
