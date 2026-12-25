import type { CalendarDate } from "@/lib/dates";

/** What a cell means; each file format decides how to write it. A plain string is text and never a formula. */
export type Cell =
  | string
  | number
  | null
  | { kind: "money"; minor: number; currency: string }
  | { kind: "date"; date: CalendarDate }
  | { kind: "rate"; bps: number };

export type Row = Cell[];

export type Sheet = {
  name: string;
  columns: Array<{ header: string; width?: number }>;
  rows: Iterable<Row> | AsyncIterable<Row>;
};

export const money = (minor: number, currency: string): Cell => ({ kind: "money", minor, currency });

export const dateCell = (date: CalendarDate | null): Cell => (date ? { kind: "date", date } : null);

export const rate = (bps: number): Cell => ({ kind: "rate", bps });
