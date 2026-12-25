import type { Prisma } from "@prisma/client";

import { logAuditEvent } from "@/lib/audit/auditLogger";
import type { Db, DbTx } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import type { InvoiceActor } from "@/lib/invoices/service";
import { firstParam, pageInfo, pageWindow, parseListQuery, type ListQuery, type SearchParams } from "@/lib/lists";

/** What a member wants to know about a reminder; the worker's states in between are "waiting". */
export const REMINDER_STATES = ["waiting", "sent", "failed", "skipped"] as const;
export type ReminderState = (typeof REMINDER_STATES)[number];

const STATUSES = { waiting: ["PENDING", "PROCESSING", "RETRY"], sent: ["SENT"], failed: ["FAILED"], skipped: ["SKIPPED"] } as const;

export type ReminderListQuery = ListQuery<"scheduled"> & { state: ReminderState | null };

export const parseReminderListQuery = (params: SearchParams): ReminderListQuery => {
  const state = firstParam(params.status)?.toLowerCase() as ReminderState | undefined;
  return { ...parseListQuery(params, ["scheduled"], { sort: "scheduled", dir: "desc" }), state: state && REMINDER_STATES.includes(state) ? state : null };
};

export const reminderDeliveryFields = {
  id: true,
  channel: true,
  status: true,
  attempts: true,
  nextAttemptAt: true,
  sentAt: true,
  deliveredAt: true,
  errorCode: true,
  occurrence: { select: { scheduledAt: true, invoice: { select: { id: true, number: true, client: true, status: true } } } },
} as const;

/** One page of the workspace's reminder deliveries, with counts per state. */
export const listReminderDeliveries = async (db: Pick<DbTx, "invoiceReminderDelivery">, organizationId: string, query: ReminderListQuery) => {
  const where: Prisma.InvoiceReminderDeliveryWhereInput = {
    occurrence: {
      organizationId,
      ...(query.q ? { invoice: { OR: (["number", "client"] as const).map((field) => ({ [field]: { contains: query.q, mode: "insensitive" as const } })) } } : {}),
    },
  };
  const [deliveries, groups] = await Promise.all([
    db.invoiceReminderDelivery.findMany({
      where: query.state ? { AND: [where, { status: { in: [...STATUSES[query.state]] } }] } : where,
      orderBy: [{ occurrence: { scheduledAt: query.dir } }, { id: query.dir }],
      ...pageWindow(query),
      select: reminderDeliveryFields,
    }),
    db.invoiceReminderDelivery.groupBy({ by: ["status"], where, _count: { _all: true } }),
  ]);
  const count = (statuses: readonly string[]) => groups.filter(({ status }) => statuses.includes(status)).reduce((sum, { _count }) => sum + _count._all, 0);
  const counts = {
    all: count(groups.map(({ status }) => status)),
    ...(Object.fromEntries(REMINDER_STATES.map((state) => [state, count(STATUSES[state])])) as Record<ReminderState, number>),
  };
  return { deliveries, counts, pagination: pageInfo(query, counts[query.state ?? "all"]) };
};

export type ReminderDeliveryView = Awaited<ReturnType<typeof listReminderDeliveries>>["deliveries"][number];

const requireOrganization = ({ organizationId }: InvoiceActor): string => {
  if (!organizationId) throw new DomainError("WORKSPACE_REQUIRED", "Reminders need a workspace", 409);
  return organizationId;
};

/**
 * Queues failed deliveries again: one, or all of the workspace. Settled invoices
 * are left out; the worker checks that once more before it sends.
 */
export const retryReminders = async (db: Db, actor: InvoiceActor, id?: string, now = new Date()): Promise<number> => {
  const organizationId = requireOrganization(actor);
  const scope = { occurrence: { organizationId } };
  if (id && !(await db.invoiceReminderDelivery.findFirst({ where: { id, ...scope }, select: { id: true } }))) throw notFoundError("Reminder");
  const queued = await db.$transaction(async (tx) => {
    const rows = await tx.invoiceReminderDelivery.updateManyAndReturn({
      where: {
        ...(id ? { id } : {}),
        status: "FAILED",
        occurrence: { organizationId, invoice: { status: { in: ["SENT", "UNPAID", "OVERDUE"] } } },
      },
      data: { status: "PENDING", attempts: 0, nextAttemptAt: now, claimedAt: null, errorCode: null, errorMessage: null, redrives: { increment: 1 } },
      select: { occurrenceId: true },
    });
    await tx.invoiceReminderOccurrence.updateMany({ where: { id: { in: rows.map(({ occurrenceId }) => occurrenceId) } }, data: { status: "PENDING" } });
    return rows.length;
  });
  if (id && queued === 0) throw new DomainError("REMINDER_NOT_FAILED", "Only a failed reminder for an open invoice can be sent again", 409);
  if (queued > 0) {
    void logAuditEvent({
      tenantId: organizationId,
      userId: actor.userId,
      action: "INVOICE_REMINDER_RETRY",
      entity: "InvoiceReminderDelivery",
      entityId: id ?? organizationId,
      details: { count: queued },
      ipAddress: actor.ipAddress,
    });
  }
  return queued;
};
