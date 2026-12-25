import { Prisma } from "@prisma/client";

import { addDays, toInstant, type CalendarDate } from "@/lib/dates";
import type { DbTx } from "@/lib/db";
import { OPEN_STATUSES } from "@/lib/invoices/ledger";

import type { DateRange } from "./period";

export type ReportDb = Pick<DbTx, "$queryRaw" | "recurringInvoice">;

/** What every report query is limited to. Amounts of different currencies are never added. */
export type ReportScope = { organizationId: string; currency: string; timeZone: string };

/** Timestamp columns hold UTC without a zone; a Date parameter would be converted to the session's zone. */
const timestampText = (instant: Date) => instant.toISOString().replace("Z", "");

/** `column` falls on one of the range's days in the workspace's time zone. */
export const within = (column: Prisma.Sql, { from, to }: DateRange, timeZone: string): Prisma.Sql =>
  Prisma.sql`${column} >= ${timestampText(toInstant(from, timeZone))}::timestamp AND ${column} < ${timestampText(toInstant(addDays(to, 1), timeZone))}::timestamp`;

/**
 * Position of `column` between the starts of `days` (ascending): 0 before the
 * first day, 1 from the first day on, and so on.
 */
export const bucketByDay = (column: Prisma.Sql, days: CalendarDate[], timeZone: string): Prisma.Sql =>
  Prisma.sql`width_bucket(${column}, ${days.map((day) => timestampText(toInstant(day, timeZone)))}::text[]::timestamp[])`;

/** Drafts are not issued yet and void invoices no longer count. */
export const ISSUED = Prisma.sql`i."status"::text <> ALL (${["DRAFT", "VOID"]})`;

export const OPEN = Prisma.sql`i."status"::text = ANY (${[...OPEN_STATUSES]})`;

/** Groups by the saved client under its current name, or by the name on the invoice when it is not linked. */
export const CLIENT = Prisma.sql`i."clientId" AS "clientId", COALESCE(c."name", i."client") AS "client"`;

export const JOIN_CLIENT = Prisma.sql`LEFT JOIN "Client" c ON c."id" = i."clientId"`;
