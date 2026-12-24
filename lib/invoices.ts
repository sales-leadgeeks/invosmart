import type { DbTx } from "@/lib/db";
import { parseInvoiceStatus } from "@/lib/schemas";

export type InvoiceForStatus = { status: unknown; dueAt: Date | null };

/** Open statuses that become OVERDUE once the due date has passed. */
const NOT_YET_OVERDUE = ["SENT", "UNPAID"] as const;

export const isInvoiceOverdue = ({ status: value, dueAt }: InvoiceForStatus, now: Date = new Date()) => {
  if (!dueAt) return false;
  const status = parseInvoiceStatus(value);
  if (status === "OVERDUE") return true;
  return dueAt.getTime() < now.getTime() && (NOT_YET_OVERDUE as readonly string[]).includes(status);
};

export const markUserOverdueInvoices = async (
  db: Pick<DbTx, "invoice">,
  userId: string,
  now: Date = new Date(),
  organizationId?: string | null,
) =>
  db.invoice.updateMany({
    where: {
      ...(organizationId ? { organizationId } : { userId }),
      dueAt: { lt: now },
      status: { in: [...NOT_YET_OVERDUE] },
    },
    data: { status: "OVERDUE" },
  });
