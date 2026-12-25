import type { Prisma } from "@prisma/client";

import type { Db } from "@/lib/db";
import { recordOverdue } from "@/lib/invoices/events";
import { parseInvoiceStatus } from "@/lib/schemas";

export type InvoiceForStatus = { status: unknown; dueAt: Date | null };

/** Open statuses that become OVERDUE once the due date has passed. */
const NOT_YET_OVERDUE = ["SENT", "UNPAID"] as const;

const MAX_OVERDUE_BATCH = 1_000;

export const isInvoiceOverdue = ({ status: value, dueAt }: InvoiceForStatus, now: Date = new Date()) => {
  if (!dueAt) return false;
  const status = parseInvoiceStatus(value);
  if (status === "OVERDUE") return true;
  return dueAt.getTime() < now.getTime() && (NOT_YET_OVERDUE as readonly string[]).includes(status);
};

/**
 * Moves the open invoices in `scope` that are past due to OVERDUE, each exactly
 * once, with their history entry, notification and webhook. The cron job does
 * this for everyone; pages do it for their workspace, so a list is right at once.
 */
export const markOverdueInvoices = async (db: Db, scope: Prisma.InvoiceWhereInput, now: Date = new Date()): Promise<number> => {
  const where = { ...scope, dueAt: { lt: now }, status: { in: [...NOT_YET_OVERDUE] } };
  // Nearly always there is nothing to do; then no transaction is opened.
  const due = await db.invoice.findMany({ where, select: { id: true }, orderBy: { id: "asc" }, take: MAX_OVERDUE_BATCH });
  if (due.length === 0) return 0;
  return db.$transaction(async (tx) => {
    // The status is part of the update itself, so of two runs at once only one changes a row.
    const changed = await tx.invoice.updateManyAndReturn({ where: { id: { in: due.map(({ id }) => id) }, status: where.status }, data: { status: "OVERDUE" } });
    for (const [organizationId, invoices] of Map.groupBy(changed, (invoice) => invoice.organizationId)) {
      if (organizationId) await recordOverdue(tx, organizationId, invoices, now);
    }
    return changed.length;
  });
};
