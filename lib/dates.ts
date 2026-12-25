/**
 * Calendar dates in a workspace's time zone. A date is "YYYY-MM-DD"; an instant
 * is a Date. Pure, no dependency: Intl knows every zone and its DST rules.
 */
export type CalendarDate = string;

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Building a formatter costs far more than using one, and an export needs two dates per row. */
const formatters = new Map<string, Intl.DateTimeFormat>();

const formatterFor = (timeZone: string): Intl.DateTimeFormat => {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
};

const zonedParts = (instant: Date, timeZone: string) => {
  const parts = formatterFor(timeZone).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
};

const pad = (value: number, length = 2) => String(value).padStart(length, "0");

export const toCalendarDate = (instant: Date, timeZone: string): CalendarDate => {
  const { year, month, day } = zonedParts(instant, timeZone);
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
};

export const parseCalendarDate = (value: string): { year: number; month: number; day: number } | null => {
  const match = DATE.exec(value);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  return check.getUTCMonth() === month - 1 && check.getUTCDate() === day ? { year, month, day } : null;
};

const requireDate = (value: CalendarDate) => {
  const parsed = parseCalendarDate(value);
  if (!parsed) throw new RangeError(`Invalid calendar date: ${value}`);
  return parsed;
};

/** The instant at which `date` shows `hour:minute:second` on a clock in `timeZone`. */
export const toInstant = (date: CalendarDate, timeZone: string, time = { hour: 0, minute: 0, second: 0 }): Date => {
  const { year, month, day } = requireDate(date);
  const wanted = Date.UTC(year, month - 1, day, time.hour, time.minute, time.second);
  let guess = wanted;
  // Two passes settle the offset, also next to a DST change.
  for (let pass = 0; pass < 2; pass += 1) {
    const shown = zonedParts(new Date(guess), timeZone);
    guess += wanted - Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute, shown.second);
  }
  return new Date(guess);
};

/** Last second of the day: an invoice due on a date is overdue from the next midnight. */
export const endOfDay = (date: CalendarDate, timeZone: string): Date =>
  toInstant(date, timeZone, { hour: 23, minute: 59, second: 59 });

/** A calendar date in a DATE column, which Prisma reads and writes as midnight UTC. */
export const toDateColumn = (date: CalendarDate): Date => {
  const { year, month, day } = requireDate(date);
  return new Date(Date.UTC(year, month - 1, day));
};

export const fromDateColumn = (value: Date): CalendarDate => fromUtc(value);

const fromUtc = (value: Date): CalendarDate =>
  `${pad(value.getUTCFullYear(), 4)}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`;

export const addDays = (date: CalendarDate, days: number): CalendarDate => {
  const { year, month, day } = requireDate(date);
  return fromUtc(new Date(Date.UTC(year, month - 1, day + days)));
};

/** Adds months; `anchorDay` (default: the date's day) is capped at the month's length, so 31 Jan + 1 is 28/29 Feb. */
export const addMonths = (date: CalendarDate, months: number, anchorDay?: number): CalendarDate => {
  const { year, month, day } = requireDate(date);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(anchorDay ?? day, lastDay));
  return fromUtc(target);
};

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export const daysBetween = (from: CalendarDate, to: CalendarDate): number => {
  const [start, end] = [requireDate(from), requireDate(to)].map(({ year, month, day }) => Date.UTC(year, month - 1, day));
  return Math.round((end - start) / 86_400_000);
};

/** How many days ago something was due. At least one, because it only counts once the day is over. */
export const daysLate = (dueAt: Date, now: Date, timeZone: string): number =>
  Math.max(1, daysBetween(toCalendarDate(dueAt, timeZone), toCalendarDate(now, timeZone)));
