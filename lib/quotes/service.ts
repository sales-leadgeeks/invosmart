import type { Prisma, QuoteStatus } from "@prisma/client";
import { z } from "zod";

import { AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import { addDays, endOfDay, parseCalendarDate, toCalendarDate } from "@/lib/dates";
import type { Db, DbTx, InvoiceRow, QuoteRow } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { publish } from "@/lib/events/publish";
import { assertClientInScope, documentColumns, readDocumentContent } from "@/lib/invoices/documents";
import { insertInvoice, invoiceScope, recordInvoiceCreated, type InvoiceActor } from "@/lib/invoices/service";
import { firstParam, pageInfo, pageWindow, parseListQuery, type ListQuery, type SearchParams } from "@/lib/lists";
import { toMajorUnits } from "@/lib/money";
import { nextDocumentNumber } from "@/lib/numbering";
import { InvoiceFormSchema } from "@/lib/schemas";
import { getDocumentDefaults } from "@/lib/tax";

/** What a quote is to the people reading it: its status, or EXPIRED. */
export type QuoteState = QuoteStatus | "EXPIRED";
export const QUOTE_STATES: QuoteState[] = ["DRAFT", "SENT", "ACCEPTED", "DECLINED", "EXPIRED"];

/** Payment term of an invoice made from a quote; the draft can be changed before it is issued. */
const INVOICE_DUE_IN_DAYS = 14;

const calendarDate = z.string().refine((value) => parseCalendarDate(value) !== null, "Invalid date");

export const QuoteInputSchema = InvoiceFormSchema.omit({ dueAt: true })
  .extend({ issuedOn: calendarDate, validUntil: calendarDate.nullish() })
  .refine(({ issuedOn, validUntil }) => !validUntil || validUntil >= issuedOn, { path: ["validUntil"], message: "The quote expires before its date" });

export type QuoteInput = z.output<typeof QuoteInputSchema>;

export const DECISIONS = ["ACCEPTED", "DECLINED"] as const;
const reason = z.string().trim().max(500).nullish();
/** An answer a member writes down, for example after a phone call. */
export const RecordDecisionSchema = z.object({ decision: z.enum(DECISIONS), reason }).strict();
/** An answer from the client, for the revision they were shown. */
export const ClientDecisionSchema = z
  .object({
    quoteId: z.string().min(1).max(200),
    token: z.string().min(1).max(1024),
    revision: z.number().int().positive(),
    decision: z.enum(DECISIONS),
    name: z.string().trim().min(1, "Enter your name").max(120),
    reason,
  })
  .strict();

const requireOrganization = ({ organizationId }: InvoiceActor): string => {
  if (!organizationId) throw new DomainError("WORKSPACE_REQUIRED", "Quotes need a workspace", 409);
  return organizationId;
};

const webhookQuote = (quote: QuoteRow) => ({
  quote: {
    id: quote.id,
    number: quote.number,
    status: quote.status,
    client: quote.client,
    clientId: quote.clientId,
    currency: quote.currency,
    total: toMajorUnits(quote.total, quote.currency),
    issuedOn: quote.issuedOn,
    validUntil: quote.validUntil,
    decidedAt: quote.decidedAt?.toISOString() ?? null,
    declineReason: quote.declineReason,
  },
});

/** Tells other systems about a quote, and the team when the client answered. */
const publishQuote = (tx: DbTx, quote: QuoteRow, event: "sent" | "accepted" | "declined", byClient = false) =>
  publish(tx, quote.organizationId, [
    {
      id: `evt_quote_${quote.id}_${event}_${quote.revision}`,
      webhook: { type: `quote.${event}`, data: webhookQuote(quote) },
      notification:
        byClient && event !== "sent"
          ? {
              type: event === "accepted" ? "quoteAccepted" : "quoteDeclined",
              href: `/app/quotes/${quote.id}`,
              data: { number: quote.number, client: quote.client, amount: quote.total, currency: quote.currency },
            }
          : undefined,
    },
  ]);

const audit = (action: string, quote: QuoteRow, actor: Pick<InvoiceActor, "ipAddress" | "source"> & { userId?: string }, details: Record<string, unknown> = {}) =>
  void logAuditEvent({
    tenantId: quote.organizationId,
    userId: actor.userId,
    action,
    entity: AuditEntity.INVOICE,
    entityId: quote.id,
    details: { number: quote.number, client: quote.client, total: quote.total, currency: quote.currency, source: actor.source, ...details },
    ipAddress: actor.ipAddress,
  });

export const quoteState = ({ status, validUntil }: Pick<QuoteRow, "status" | "validUntil">, today: string): QuoteState =>
  status === "SENT" && validUntil !== null && validUntil < today ? "EXPIRED" : status;

const quoteColumns = async (tx: DbTx, actor: InvoiceActor, input: QuoteInput) => {
  await assertClientInScope(tx, invoiceScope(actor), input.clientId);
  const defaults = await getDocumentDefaults(tx, actor.organizationId);
  return {
    timeZone: defaults.timeZone,
    columns: {
      ...documentColumns(input, defaults),
      client: input.client,
      clientId: input.clientId ?? null,
      notes: input.notes ?? null,
      issuedOn: input.issuedOn,
      validUntil: input.validUntil ?? null,
    },
  };
};

export const createQuote = async (db: Db, actor: InvoiceActor, input: QuoteInput, now = new Date()): Promise<QuoteRow> => {
  const organizationId = requireOrganization(actor);
  const quote = await db.$transaction(async (tx) => {
    const { columns, timeZone } = await quoteColumns(tx, actor, input);
    const number = await nextDocumentNumber(tx, { scope: organizationId, kind: "quote", date: now, timeZone });
    return tx.quote.create({ data: { ...columns, number, organizationId, userId: actor.userId } });
  });
  audit("QUOTE_CREATE", quote, actor);
  return quote;
};

/** Locks the quote, so an answer and an edit cannot pass each other. */
const lockQuote = async (tx: DbTx, where: { id: string; organizationId?: string }): Promise<QuoteRow> => {
  // Checked before locking, so another workspace's row is never locked.
  if (!(await tx.quote.findFirst({ where, select: { id: true } }))) throw notFoundError("Quote");
  await tx.$queryRaw`SELECT "id" FROM "Quote" WHERE "id" = ${where.id} FOR UPDATE`;
  const quote = await tx.quote.findFirst({ where });
  if (!quote) throw notFoundError("Quote");
  return quote;
};

const lockOwnQuote = (tx: DbTx, actor: InvoiceActor, id: string) => lockQuote(tx, { id, organizationId: requireOrganization(actor) });

const assertNotAccepted = (quote: QuoteRow) => {
  if (quote.status === "ACCEPTED") throw new DomainError("QUOTE_ACCEPTED", "An accepted quote cannot be changed", 409);
};

/** A sent quote stays open with a new revision; a declined one becomes a draft again. */
export const updateQuote = async (db: Db, actor: InvoiceActor, id: string, input: QuoteInput): Promise<QuoteRow> => {
  const updated = await db.$transaction(async (tx) => {
    const existing = await lockOwnQuote(tx, actor, id);
    assertNotAccepted(existing);
    const { columns } = await quoteColumns(tx, actor, input);
    const reopened = existing.status === "DECLINED" ? ({ status: "DRAFT", decidedAt: null, decidedBy: null, declineReason: null } as const) : {};
    return tx.quote.update({ where: { id }, data: { ...columns, ...reopened, revision: { increment: 1 } } });
  });
  audit("QUOTE_UPDATE", updated, actor, { revision: updated.revision });
  return updated;
};

/** Issues a draft without email: the member shares the link themselves. */
export const markQuoteSent = async (db: Db, actor: InvoiceActor, id: string, sentTo: string | null = null, now = new Date()): Promise<QuoteRow> => {
  const updated = await db.$transaction(async (tx) => {
    const existing = await lockOwnQuote(tx, actor, id);
    // Emailed again after the client answered: the answer stands.
    if (existing.status !== "DRAFT" && existing.status !== "SENT") return existing;
    if (existing.status === "SENT" && !sentTo) return existing;
    const sent = await tx.quote.update({ where: { id }, data: { status: "SENT", sentAt: now, ...(sentTo ? { sentTo } : {}) } });
    await publishQuote(tx, sent, "sent");
    return sent;
  });
  audit("QUOTE_SENT", updated, actor, sentTo ? { to: sentTo } : {});
  return updated;
};

export const deleteQuote = async (db: Db, actor: InvoiceActor, id: string): Promise<void> => {
  const quote = await db.$transaction(async (tx) => {
    const existing = await lockOwnQuote(tx, actor, id);
    assertNotAccepted(existing);
    await tx.quote.delete({ where: { id } });
    return existing;
  });
  audit("QUOTE_DELETE", quote, actor);
};

type Decision = { decision: (typeof DECISIONS)[number]; reason?: string | null };

const decide = async (tx: DbTx, quote: QuoteRow, { decision, reason: why }: Decision, decidedBy: string | null, now: Date) => {
  if (quote.status !== "SENT") throw new DomainError("QUOTE_NOT_OPEN", "This quote is not waiting for an answer", 409);
  const decided = await tx.quote.update({
    where: { id: quote.id },
    data: { status: decision, decidedAt: now, decidedBy, declineReason: decision === "DECLINED" ? why || null : null },
  });
  await publishQuote(tx, decided, decision === "ACCEPTED" ? "accepted" : "declined", decidedBy !== null);
  return decided;
};

/** A member records the client's answer. Also possible after the quote expired. */
export const recordDecision = async (db: Db, actor: InvoiceActor, id: string, input: Decision, now = new Date()): Promise<QuoteRow> => {
  const quote = await db.$transaction(async (tx) => decide(tx, await lockOwnQuote(tx, actor, id), input, null, now));
  audit(`QUOTE_${input.decision}`, quote, actor, { recordedBy: "member" });
  return quote;
};

/**
 * The client answers through the signed link, whose token the caller has
 * verified. Repeating the same answer succeeds, so a double click or a retry
 * after a lost response is harmless.
 */
export const decideAsClient = async (
  db: Db,
  { id, revision, name, ipAddress, ...input }: Decision & { id: string; revision: number; name: string; ipAddress?: string | null },
  now = new Date(),
): Promise<QuoteRow> => {
  const { quote, changed } = await db.$transaction(async (tx) => {
    const existing = await lockQuote(tx, { id });
    if (existing.status === "DRAFT") throw notFoundError("Quote");
    if (existing.revision !== revision) throw new DomainError("QUOTE_CHANGED", "The quote changed since you opened it", 409);
    if (existing.status === input.decision) return { quote: existing, changed: false };
    const { timeZone } = await tx.organization.findUniqueOrThrow({ where: { id: existing.organizationId }, select: { timeZone: true } });
    if (quoteState(existing, toCalendarDate(now, timeZone)) === "EXPIRED") throw new DomainError("QUOTE_EXPIRED", "This quote has expired", 409);
    return { quote: await decide(tx, existing, input, name, now), changed: true };
  });
  if (changed) audit(`QUOTE_${input.decision}`, quote, { source: "client-link", ipAddress }, { recordedBy: "client", name });
  return quote;
};

/** The draft invoice of an accepted quote. Asking again returns the same invoice. */
export const convertQuote = async (db: Db, actor: InvoiceActor, id: string, now = new Date()): Promise<{ invoice: InvoiceRow; created: boolean }> => {
  const result = await db.$transaction(async (tx) => {
    const quote = await lockOwnQuote(tx, actor, id);
    const existing = await tx.invoice.findUnique({ where: { quoteId: id } });
    if (existing) return { invoice: existing, created: false };
    if (quote.status !== "ACCEPTED") throw new DomainError("QUOTE_NOT_ACCEPTED", "Only an accepted quote can become an invoice", 409);
    const { timeZone } = await getDocumentDefaults(tx, actor.organizationId);
    const invoice = await insertInvoice(tx, { ...actor, source: "quote" }, {
      ...readDocumentContent(quote),
      client: quote.client,
      clientId: quote.clientId,
      notes: quote.notes,
      issuedAt: now,
      dueAt: endOfDay(addDays(toCalendarDate(now, timeZone), INVOICE_DUE_IN_DAYS), timeZone).toISOString(),
    });
    return { invoice: await tx.invoice.update({ where: { id: invoice.id }, data: { quoteId: id } }), created: true };
  });
  if (result.created) recordInvoiceCreated(result.invoice, { ...actor, source: "quote" }, { quoteId: id });
  return result;
};

const SORTS = ["created", "number", "client", "total", "expires"] as const;
export type QuoteListQuery = ListQuery<(typeof SORTS)[number]> & { state: QuoteState | null };

export const parseQuoteListQuery = (params: SearchParams): QuoteListQuery => {
  const state = firstParam(params.status)?.toUpperCase() as QuoteState | undefined;
  return { ...parseListQuery(params, SORTS, { sort: "created", dir: "desc" }), state: state && QUOTE_STATES.includes(state) ? state : null };
};

export const quoteStateWhere = (state: QuoteState, today: string): Prisma.QuoteWhereInput => {
  if (state === "EXPIRED") return { status: "SENT", validUntil: { lt: today } };
  if (state === "SENT") return { status: "SENT", OR: [{ validUntil: null }, { validUntil: { gte: today } }] };
  return { status: state };
};

export type QuoteCounts = Record<QuoteState | "ALL", number>;

export const listQuotes = async (db: Pick<DbTx, "quote">, organizationId: string, query: QuoteListQuery, timeZone: string, now = new Date()) => {
  const today = toCalendarDate(now, timeZone);
  const contains = { contains: query.q, mode: "insensitive" as const };
  const where: Prisma.QuoteWhereInput = { organizationId, ...(query.q ? { OR: [{ number: contains }, { client: contains }] } : {}) };
  const orderBy: Prisma.QuoteOrderByWithRelationInput =
    query.sort === "expires"
      ? { validUntil: { sort: query.dir, nulls: "last" } }
      : { [{ created: "createdAt", number: "number", client: "client", total: "total" }[query.sort]]: query.dir };
  const [quotes, groups, expired] = await Promise.all([
    db.quote.findMany({
      where: query.state ? { AND: [where, quoteStateWhere(query.state, today)] } : where,
      orderBy: [orderBy, { id: query.dir }],
      ...pageWindow(query),
    }),
    db.quote.groupBy({ by: ["status"], where, _count: { _all: true } }),
    db.quote.count({ where: { AND: [where, quoteStateWhere("EXPIRED", today)] } }),
  ]);
  const counts = Object.fromEntries([...QUOTE_STATES, "ALL"].map((state) => [state, 0])) as QuoteCounts;
  for (const { status, _count } of groups) {
    counts[status] = _count._all;
    counts.ALL += _count._all;
  }
  counts.SENT -= expired;
  counts.EXPIRED = expired;
  return {
    quotes: quotes.map((quote) => ({ ...quote, state: quoteState(quote, today) })),
    counts,
    pagination: pageInfo(query, counts[query.state ?? "ALL"]),
  };
};
