import type { Prisma } from "@prisma/client";
import type { z } from "zod";

import { AuditAction, AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import type { DbTx } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { paidRevenueByClient } from "@/lib/invoices/revenue";
import { invoiceScope, type InvoiceActor } from "@/lib/invoices/service";
import { pageInfo, pageWindow, parseListQuery, type ListQuery, type SearchParams } from "@/lib/lists";
import type { ClientCreateSchema, ClientUpdateSchema } from "@/lib/schemas";
import { isUniqueConstraintError } from "@/lib/workspaces";

export const CLIENT_SORTS = ["created", "name", "company"] as const;
export type ClientListQuery = ListQuery<(typeof CLIENT_SORTS)[number]>;

export const parseClientListQuery = (params: SearchParams, pageSize?: number): ClientListQuery =>
  parseListQuery(params, CLIENT_SORTS, { sort: "created", dir: "desc", pageSize });

const clientWhere = (scope: Prisma.ClientWhereInput, q: string): Prisma.ClientWhereInput =>
  q
    ? {
        AND: [
          scope,
          { OR: (["name", "company", "email"] as const).map((field) => ({ [field]: { contains: q, mode: "insensitive" as const } })) },
        ],
      }
    : scope;

const SORT_FIELDS = { created: "createdAt", name: "name", company: "company" } as const;

/** One page of clients with their number of invoices and what they paid. */
export const listClients = async (db: Pick<DbTx, "client" | "invoice">, scope: Prisma.ClientWhereInput, query: ClientListQuery) => {
  const where = clientWhere(scope, query.q);
  const [rows, total] = await Promise.all([
    db.client.findMany({
      where,
      orderBy: [query.sort === "company" ? { company: { sort: query.dir, nulls: "last" } } : { [SORT_FIELDS[query.sort]]: query.dir }, { id: query.dir }],
      ...pageWindow(query),
      include: { _count: { select: { invoices: true } } },
    }),
    db.client.count({ where }),
  ]);
  const revenue = await paidRevenueByClient(db, scope as Prisma.InvoiceWhereInput, rows.map(({ id }) => id));
  return {
    clients: rows.map((client) => ({ ...client, invoiceCount: client._count.invoices, revenue: revenue.get(client.id) ?? [] })),
    pagination: pageInfo(query, total),
  };
};

const emailConflict = () => new DomainError("CLIENT_EMAIL_CONFLICT", "A client with this email already exists in this workspace.", 409, "email");

const assertEmailFree = async (db: Pick<DbTx, "client">, actor: InvoiceActor, email: string | null | undefined, exceptId?: string) => {
  if (!email) return;
  const taken = await db.client.findFirst({
    where: { ...invoiceScope(actor), email, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (taken) throw emailConflict();
};

/** A write that races the check above hits @@unique([organizationId, email]). */
const withConflict = async <T>(write: Promise<T>): Promise<T> => {
  try {
    return await write;
  } catch (error) {
    throw isUniqueConstraintError(error) ? emailConflict() : error;
  }
};

const audit = (action: string, actor: InvoiceActor, client: { id: string; name: string; email?: string | null }) =>
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action,
    entity: AuditEntity.CLIENT,
    entityId: client.id,
    details: { name: client.name, email: client.email, source: actor.source },
    ipAddress: actor.ipAddress,
  });

export const createClient = async (db: Pick<DbTx, "client">, actor: InvoiceActor, input: z.output<typeof ClientCreateSchema>) => {
  await assertEmailFree(db, actor, input.email);
  const client = await withConflict(
    db.client.create({
      data: { ...input, userId: actor.userId, ...(actor.organizationId ? { organizationId: actor.organizationId } : {}) },
    }),
  );
  audit(AuditAction.CLIENT_CREATE, actor, client);
  return client;
};

const findClient = async (db: Pick<DbTx, "client">, actor: InvoiceActor, id: string) => {
  const client = await db.client.findFirst({ where: { id, ...invoiceScope(actor) } });
  if (!client) throw notFoundError("Client");
  return client;
};

export const updateClient = async (
  db: Pick<DbTx, "client">,
  actor: InvoiceActor,
  id: string,
  input: Partial<Omit<z.output<typeof ClientUpdateSchema>, "id">>,
) => {
  const existing = await findClient(db, actor, id);
  await assertEmailFree(db, actor, input.email, id);
  // A new address starts with a clean record.
  const emailProblem = input.email !== undefined && input.email !== existing.email ? { emailProblem: null } : {};
  const client = await withConflict(db.client.update({ where: { id }, data: { ...input, ...emailProblem } }));
  audit(AuditAction.CLIENT_UPDATE, actor, client);
  return client;
};

/** Clients with documents stay: invoices and templates refer to them. */
export const deleteClient = async (db: Pick<DbTx, "client" | "invoice">, actor: InvoiceActor, id: string): Promise<void> => {
  const client = await findClient(db, actor, id);
  if ((await db.invoice.count({ where: { clientId: id } })) > 0) {
    throw new DomainError("CLIENT_HAS_INVOICES", "Cannot delete client with existing invoices.", 409);
  }
  await db.client.delete({ where: { id } });
  audit(AuditAction.CLIENT_DELETE, actor, client);
};
