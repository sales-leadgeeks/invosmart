import { Prisma } from "@prisma/client";

import { addDays, type CalendarDate } from "@/lib/dates";
import { fromBigInt } from "@/lib/db";

import { bucketByDay, CLIENT, JOIN_CLIENT, OPEN, type ReportDb, type ReportScope } from "./sql";

/** Whole calendar days past the due date. An invoice without one is never late. */
export const AGING_BUCKETS = ["current", "days1to30", "days31to60", "days61to90", "over90"] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

export type AgingAmounts = Record<AgingBucket | "total", number>;
export type AgingRow = AgingAmounts & { clientId: string | null; client: string; invoices: number };
export type AgingReport = { clients: AgingRow[]; totals: AgingAmounts; invoices: number };

/** What width_bucket answers for the day starts below, oldest first. */
const BY_POSITION: AgingBucket[] = ["over90", "days61to90", "days31to60", "days1to30", "current"];

const emptyAmounts = (): AgingAmounts => ({ current: 0, days1to30: 0, days31to60: 0, days61to90: 0, over90: 0, total: 0 });

/** Balance due on open invoices, by client and age, on `today`. */
export const agingReport = async (db: ReportDb, { organizationId, currency, timeZone }: ReportScope, today: CalendarDate): Promise<AgingReport> => {
  const dayStarts = [-90, -60, -30, 0].map((days) => addDays(today, days));
  const rows = await db.$queryRaw<Array<{ clientId: string | null; client: string; position: number | null; amount: bigint; invoices: number }>>`
    SELECT ${CLIENT}, ${bucketByDay(Prisma.sql`i."dueAt"`, dayStarts, timeZone)} AS "position",
      sum(i."totalMinor" - i."paidMinor" - i."creditedMinor")::bigint AS "amount", count(*)::int AS "invoices"
    FROM "Invoice" i ${JOIN_CLIENT}
    WHERE i."organizationId" = ${organizationId} AND i."currency" = ${currency} AND ${OPEN}
      AND i."totalMinor" - i."paidMinor" - i."creditedMinor" > 0
    GROUP BY 1, 2, 3`;

  const clients = new Map<string, AgingRow>();
  const totals = emptyAmounts();
  let invoices = 0;
  for (const row of rows) {
    const key = JSON.stringify([row.clientId, row.client]);
    const client = clients.get(key) ?? { ...emptyAmounts(), clientId: row.clientId, client: row.client, invoices: 0 };
    const bucket = row.position === null ? "current" : BY_POSITION[row.position];
    const amount = fromBigInt(row.amount);
    for (const sums of [client, totals]) {
      sums[bucket] += amount;
      sums.total += amount;
    }
    client.invoices += row.invoices;
    invoices += row.invoices;
    clients.set(key, client);
  }
  return {
    clients: [...clients.values()].sort((left, right) => right.total - left.total || left.client.localeCompare(right.client)),
    totals,
    invoices,
  };
};
