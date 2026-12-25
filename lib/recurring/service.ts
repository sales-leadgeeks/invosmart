import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import { assertMayEmailClients } from "@/lib/auth/confirmed-email";
import { parseCalendarDate, toCalendarDate } from "@/lib/dates";
import type { Db, DbTx, RecurringInvoiceRow } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { assertClientInScope, documentColumns } from "@/lib/invoices/documents";
import { invoiceScope, type InvoiceActor } from "@/lib/invoices/service";
import { pageInfo, pageWindow, parseListQuery, type ListQuery, type SearchParams } from "@/lib/lists";
import { InvoiceFormSchema } from "@/lib/schemas";
import { getDocumentDefaults } from "@/lib/tax";

import { FREQUENCIES, nextPosition, occurrenceOn, RECURRENCES } from "./schedule";

const calendarDate = z.string().refine((value) => parseCalendarDate(value) !== null, "Invalid date");

export const RecurringInputSchema = InvoiceFormSchema.omit({ dueAt: true })
  .extend({
    frequency: z.enum(FREQUENCIES as [string, ...string[]]).transform((value) => value as keyof typeof RECURRENCES),
    startOn: calendarDate,
    endOn: calendarDate.nullish(),
    dueInDays: z.number().int().min(0).max(365).nullish(),
    autoSend: z.boolean().default(false),
  })
  .refine(({ startOn, endOn }) => !endOn || endOn >= startOn, { path: ["endOn"], message: "The end date is before the start date" });

export type RecurringInput = z.output<typeof RecurringInputSchema>;

export const RecurringStatusSchema = z.object({ status: z.enum(["ACTIVE", "PAUSED"]) }).strict();

const requireOrganization = ({ organizationId }: InvoiceActor): string => {
  if (!organizationId) throw new DomainError("WORKSPACE_REQUIRED", "Recurring invoices need a workspace", 409);
  return organizationId;
};

const audit = (actor: InvoiceActor, action: string, schedule: RecurringInvoiceRow, details: Record<string, unknown> = {}) =>
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action,
    entity: AuditEntity.INVOICE,
    entityId: schedule.id,
    details: { client: schedule.client, total: schedule.total, currency: schedule.currency, source: actor.source, ...details },
    ipAddress: actor.ipAddress,
  });

/** Everything the input decides, priced; shared by create and update. */
const scheduleColumns = async (db: DbTx, actor: InvoiceActor, input: RecurringInput) => {
  await assertClientInScope(db, invoiceScope(actor), input.clientId);
  const defaults = await getDocumentDefaults(db, actor.organizationId);
  if (input.autoSend) {
    await assertMayEmailClients(db, actor.userId);
    const client = input.clientId ? await db.client.findFirst({ where: { id: input.clientId }, select: { email: true } }) : null;
    if (!client?.email) throw new DomainError("AUTO_SEND_NEEDS_EMAIL", "Automatic sending needs a saved client with an email address", 400, "autoSend");
  }
  return {
    today: toCalendarDate(new Date(), defaults.timeZone),
    columns: {
      ...documentColumns(input, defaults),
      client: input.client,
      clientId: input.clientId ?? null,
      notes: input.notes ?? null,
      ...RECURRENCES[input.frequency],
      startOn: input.startOn,
      endOn: input.endOn ?? null,
      dueInDays: input.dueInDays ?? null,
      autoSend: input.autoSend,
    },
  };
};

export const createRecurring = async (db: Db, actor: InvoiceActor, input: RecurringInput): Promise<RecurringInvoiceRow> => {
  const organizationId = requireOrganization(actor);
  const { columns, today } = await scheduleColumns(db, actor, input);
  if (columns.startOn < today) throw new DomainError("START_IN_PAST", "The first date must be today or later", 400, "startOn");
  const schedule = await db.recurringInvoice.create({ data: { ...columns, organizationId, userId: actor.userId, nextOn: occurrenceOn(columns, 0) } });
  audit(actor, "RECURRING_CREATE", schedule, { startOn: schedule.startOn, unit: schedule.unit, interval: schedule.interval });
  return schedule;
};

/** Finds the schedule in the actor's workspace and locks it, so a cron run does not use a half-made change. */
const lockSchedule = async (tx: DbTx, actor: InvoiceActor, id: string): Promise<RecurringInvoiceRow> => {
  const organizationId = requireOrganization(actor);
  await tx.$queryRaw`SELECT "id" FROM "RecurringInvoice" WHERE "id" = ${id} AND "organizationId" = ${organizationId} FOR UPDATE`;
  const schedule = await tx.recurringInvoice.findFirst({ where: { id, organizationId } });
  if (!schedule) throw notFoundError("Recurring invoice");
  return schedule;
};

/**
 * Invoices of a schedule are made and emailed in the name of its owner. When
 * that person leaves, the owner of the workspace takes over, so it goes on.
 */
export const handOverSchedules = async (tx: DbTx, { userId, organizationId }: { userId: string; organizationId?: string }): Promise<void> => {
  const owners = await tx.membership.findMany({
    where: { role: "OWNER", userId: { not: userId }, organization: { recurringInvoices: { some: { userId } } }, ...(organizationId ? { organizationId } : {}) },
    select: { organizationId: true, userId: true },
  });
  for (const owner of owners) await tx.recurringInvoice.updateMany({ where: { organizationId: owner.organizationId, userId }, data: { userId: owner.userId } });
};

/** Changes apply to invoices that do not exist yet. A new start or frequency restarts the count. */
export const updateRecurring = async (db: Db, actor: InvoiceActor, id: string, input: RecurringInput): Promise<RecurringInvoiceRow> => {
  const updated = await db.$transaction(async (tx) => {
    const existing = await lockSchedule(tx, actor, id);
    const { columns, today } = await scheduleColumns(tx, actor, input);
    const restarted = (["startOn", "unit", "interval"] as const).some((key) => columns[key] !== existing[key]);
    if (restarted && columns.startOn < today) throw new DomainError("START_IN_PAST", "The first date must be today or later", 400, "startOn");
    const position = restarted ? 0 : existing.position;
    const nextOn = occurrenceOn(columns, position);
    return tx.recurringInvoice.update({
      where: { id },
      data: {
        ...columns,
        // Whoever set it up last answers for it.
        userId: actor.userId,
        position,
        nextOn,
        lastError: null,
        // A later end date brings an ended schedule back.
        status: nextOn === null ? "ENDED" : existing.status === "ENDED" ? "ACTIVE" : existing.status,
      },
    });
  });
  audit(actor, "RECURRING_UPDATE", updated);
  return updated;
};

/** Occurrences that pass during a pause are skipped, not made up for. */
export const setRecurringStatus = async (db: Db, actor: InvoiceActor, id: string, status: "ACTIVE" | "PAUSED"): Promise<RecurringInvoiceRow> => {
  const updated = await db.$transaction(async (tx) => {
    const schedule = await lockSchedule(tx, actor, id);
    if (schedule.status === "ENDED") throw new DomainError("RECURRING_ENDED", "This schedule has ended", 409);
    if (schedule.status === status) return schedule;
    if (status === "PAUSED") return tx.recurringInvoice.update({ where: { id }, data: { status } });
    const { timeZone } = await getDocumentDefaults(tx, actor.organizationId);
    const position = nextPosition(schedule, schedule.position, toCalendarDate(new Date(), timeZone));
    const nextOn = occurrenceOn(schedule, position);
    return tx.recurringInvoice.update({ where: { id }, data: { status: nextOn ? "ACTIVE" : "ENDED", userId: actor.userId, position, nextOn, lastError: null } });
  });
  audit(actor, "RECURRING_STATUS", updated, { status: updated.status });
  return updated;
};

/** Removes the schedule; the invoices it made stay. */
export const deleteRecurring = async (db: Db, actor: InvoiceActor, id: string): Promise<void> => {
  const schedule = await db.$transaction(async (tx) => {
    const existing = await lockSchedule(tx, actor, id);
    await tx.recurringInvoice.delete({ where: { id } });
    return existing;
  });
  audit(actor, "RECURRING_DELETE", schedule);
};

const SORTS = ["next", "client", "total", "created"] as const;
export type RecurringListQuery = ListQuery<(typeof SORTS)[number]>;

export const parseRecurringListQuery = (params: SearchParams): RecurringListQuery => parseListQuery(params, SORTS, { sort: "next", dir: "asc" });

export const listRecurring = async (db: Pick<DbTx, "recurringInvoice">, organizationId: string, query: RecurringListQuery) => {
  const where: Prisma.RecurringInvoiceWhereInput = {
    organizationId,
    ...(query.q ? { client: { contains: query.q, mode: "insensitive" } } : {}),
  };
  const orderBy: Prisma.RecurringInvoiceOrderByWithRelationInput =
    query.sort === "next" ? { nextOn: { sort: query.dir, nulls: "last" } } : { [{ client: "client", total: "total", created: "createdAt" }[query.sort]]: query.dir };
  const [schedules, total] = await Promise.all([
    db.recurringInvoice.findMany({ where, orderBy: [orderBy, { id: query.dir }], ...pageWindow(query) }),
    db.recurringInvoice.count({ where }),
  ]);
  return { schedules, pagination: pageInfo(query, total) };
};
