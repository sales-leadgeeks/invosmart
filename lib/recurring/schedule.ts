import { addDays, addMonths, type CalendarDate } from "@/lib/dates";

export const RECURRENCES = {
  weekly: { unit: "WEEK", interval: 1 },
  biweekly: { unit: "WEEK", interval: 2 },
  monthly: { unit: "MONTH", interval: 1 },
  quarterly: { unit: "MONTH", interval: 3 },
  semiannually: { unit: "MONTH", interval: 6 },
  yearly: { unit: "YEAR", interval: 1 },
} as const;

export type Frequency = keyof typeof RECURRENCES;
export const FREQUENCIES = Object.keys(RECURRENCES) as Frequency[];

export type Schedule = { unit: string; interval: number; startOn: CalendarDate; endOn: CalendarDate | null };

export const frequencyOf = ({ unit, interval }: Pick<Schedule, "unit" | "interval">): Frequency =>
  FREQUENCIES.find((key) => RECURRENCES[key].unit === unit && RECURRENCES[key].interval === interval) ?? "monthly";

/**
 * The date of occurrence `position` (the first is 0), or null after the end
 * date. Counted from the start, not from the previous date: a schedule that
 * starts on 31 January runs on 28 February and on 31 March again.
 */
export const occurrenceOn = ({ unit, interval, startOn, endOn }: Schedule, position: number): CalendarDate | null => {
  const steps = position * interval;
  const date = unit === "WEEK" ? addDays(startOn, steps * 7) : addMonths(startOn, unit === "YEAR" ? steps * 12 : steps);
  return endOn && date > endOn ? null : date;
};

/** The first occurrence on or after `from`; used to skip what passed during a pause. */
export const nextPosition = (schedule: Schedule, position: number, from: CalendarDate): number => {
  let next = position;
  for (let date = occurrenceOn(schedule, next); date !== null && date < from; date = occurrenceOn(schedule, next)) next += 1;
  return next;
};

export const upcoming = (schedule: Schedule, position: number, count: number): CalendarDate[] =>
  Array.from({ length: count }, (_, index) => occurrenceOn(schedule, position + index)).filter((date): date is CalendarDate => date !== null);
