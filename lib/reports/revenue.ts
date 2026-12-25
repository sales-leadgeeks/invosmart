import { Prisma } from "@prisma/client";

import { fromBigInt } from "@/lib/db";

import type { DateRange } from "./period";
import { CLIENT, ISSUED, JOIN_CLIENT, within, type ReportDb, type ReportScope } from "./sql";

export type RevenueRow = {
  clientId: string | null;
  client: string;
  invoices: number;
  /** Issued in the period, minus the credit notes of the period. */
  invoiced: number;
  /** Payments of the period, minus what was refunded of them. */
  received: number;
  /** From issue to full payment, for invoices that were settled in the period. */
  averageDaysToPay: number | null;
};

export type RevenueReport = { clients: RevenueRow[]; totals: Pick<RevenueRow, "invoices" | "invoiced" | "received"> };

/** Tax included, by client. */
export const revenueReport = async (db: ReportDb, { organizationId, currency, timeZone }: ReportScope, range: DateRange): Promise<RevenueReport> => {
  const mine = Prisma.sql`i."organizationId" = ${organizationId} AND i."currency" = ${currency} AND ${ISSUED}`;
  const rows = await db.$queryRaw<
    Array<{ clientId: string | null; client: string; invoices: number; invoiced: bigint; received: bigint; averageDaysToPay: number | null }>
  >`
    SELECT "clientId", "client", sum("invoices")::int AS "invoices", sum("invoiced")::bigint AS "invoiced",
      sum("received")::bigint AS "received", avg("daysToPay")::float8 AS "averageDaysToPay"
    FROM (
      SELECT ${CLIENT}, 1 AS "invoices", i."totalMinor" AS "invoiced", 0 AS "received", NULL::float8 AS "daysToPay"
      FROM "Invoice" i ${JOIN_CLIENT}
      WHERE ${mine} AND ${within(Prisma.sql`i."issuedAt"`, range, timeZone)}
      UNION ALL
      SELECT ${CLIENT}, 0, -n."amountMinor", 0, NULL
      FROM "CreditNote" n JOIN "Invoice" i ON i."id" = n."invoiceId" ${JOIN_CLIENT}
      WHERE ${mine} AND ${within(Prisma.sql`n."issuedAt"`, range, timeZone)}
      UNION ALL
      SELECT ${CLIENT}, 0, 0, p."paidAmountMinor" - p."refundedAmountMinor", NULL
      FROM "Payment" p JOIN "Invoice" i ON i."id" = p."invoiceId" ${JOIN_CLIENT}
      WHERE ${mine} AND ${within(Prisma.sql`p."paidAt"`, range, timeZone)}
      UNION ALL
      SELECT ${CLIENT}, 0, 0, 0, GREATEST(0, EXTRACT(EPOCH FROM i."paidAt" - i."issuedAt") / 86400)
      FROM "Invoice" i ${JOIN_CLIENT}
      WHERE ${mine} AND i."status" = 'PAID' AND ${within(Prisma.sql`i."paidAt"`, range, timeZone)}
    ) AS activity
    GROUP BY 1, 2`;

  const clients = rows
    .map((row) => ({ ...row, invoiced: fromBigInt(row.invoiced), received: fromBigInt(row.received) }))
    .sort((left, right) => right.received - left.received || right.invoiced - left.invoiced || left.client.localeCompare(right.client));
  const sum = (key: "invoices" | "invoiced" | "received") => clients.reduce((total, row) => total + row[key], 0);
  return { clients, totals: { invoices: sum("invoices"), invoiced: sum("invoiced"), received: sum("received") } };
};
