import { addMonths, parseCalendarDate, type CalendarDate } from "@/lib/dates";
import { firstParam, type SearchParams } from "@/lib/lists";

/** Calendar dates, both included, in the workspace's time zone. */
export type DateRange = { from: CalendarDate; to: CalendarDate };

export const PERIOD_PRESETS = ["this-month", "last-month", "this-quarter", "last-quarter", "this-year", "last-year"] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];
export type Period = DateRange & { preset: PeriodPreset | "custom" };

/** Longest custom period, so a report by month stays readable and cheap. */
const MAX_MONTHS = 120;

const firstOfMonth = (date: CalendarDate): CalendarDate => `${date.slice(0, 8)}01`;
const lastOfMonth = (date: CalendarDate): CalendarDate => addMonths(firstOfMonth(date), 0, 31);

/** `months` months starting `offset` blocks from the block that contains `today`. */
const block = (today: CalendarDate, months: number, offset: number): DateRange => {
  const month = Number(today.slice(5, 7)) - 1;
  const start = addMonths(firstOfMonth(today), -(month % months) + offset * months);
  return { from: start, to: lastOfMonth(addMonths(start, months - 1)) };
};

const presetRange = (preset: PeriodPreset, today: CalendarDate): DateRange => {
  const [which, unit] = preset.split("-");
  return block(today, unit === "month" ? 1 : unit === "quarter" ? 3 : 12, which === "this" ? 0 : -1);
};

const customRange = (from: string | undefined, to: string | undefined): DateRange | null => {
  if (!from || !to || !parseCalendarDate(from) || !parseCalendarDate(to) || from > to) return null;
  const earliest = addMonths(firstOfMonth(to), 1 - MAX_MONTHS);
  return { from: from < earliest ? earliest : from, to };
};

/** Reads `period`, or `from` and `to` for a custom one; anything unusable becomes `fallback`. */
export const parsePeriod = (params: SearchParams, today: CalendarDate, fallback: PeriodPreset): Period => {
  const requested = firstParam(params.period);
  if (requested === "custom") {
    const range = customRange(firstParam(params.from), firstParam(params.to));
    if (range) return { preset: "custom", ...range };
  }
  const preset = PERIOD_PRESETS.find((value) => value === requested) ?? fallback;
  return { preset, ...presetRange(preset, today) };
};

/** First day of every month that the range touches. */
export const monthsOf = ({ from, to }: DateRange): CalendarDate[] => {
  const months: CalendarDate[] = [];
  for (let month = firstOfMonth(from); month <= to; month = addMonths(month, 1)) months.push(month);
  return months;
};
