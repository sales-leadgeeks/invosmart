import type { DbTx, InvoiceRow } from "@/lib/db";
import type { InvoiceEventType } from "@/lib/invoices/events";

export type TimelineEntry = {
  id: string;
  type: InvoiceEventType;
  at: Date;
  /** Null when nobody in the workspace did it: a webhook, a cron run or the client. */
  actor: string | null;
  data: Record<string, unknown>;
};

/** Everything recorded about one invoice, newest first. The invoice is already authorized. */
export const loadTimeline = async (db: Pick<DbTx, "invoiceEvent" | "user">, invoice: Pick<InvoiceRow, "id" | "createdAt">): Promise<TimelineEntry[]> => {
  const events = await db.invoiceEvent.findMany({
    where: { invoiceId: invoice.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
  });
  const actorIds = [...new Set(events.flatMap(({ actorId }) => (actorId ? [actorId] : [])))];
  const actors = new Map(
    (actorIds.length > 0 ? await db.user.findMany({ where: { id: { in: actorIds }, deletedAt: null }, select: { id: true, name: true, email: true } }) : []).map(
      (user) => [user.id, user.name || user.email],
    ),
  );
  const entries = events.map((event) => ({
    id: event.id,
    type: event.type as InvoiceEventType,
    at: event.createdAt,
    actor: event.actorId ? (actors.get(event.actorId) ?? null) : null,
    data: event.data as Record<string, unknown>,
  }));
  // Invoices older than the timeline have no CREATED event.
  if (events.length < 200 && !entries.some(({ type }) => type === "CREATED")) {
    entries.push({ id: `${invoice.id}-created`, type: "CREATED", at: invoice.createdAt, actor: null, data: {} });
  }
  return entries;
};
