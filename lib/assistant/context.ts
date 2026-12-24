import { toCalendarDate, type CalendarDate } from "@/lib/dates";
import type { Db } from "@/lib/db";
import type { Locale } from "@/lib/i18n/core";
import type { InvoiceActor } from "@/lib/invoices/service";
import { getDocumentDefaults, type DocumentDefaults } from "@/lib/tax";

/**
 * Everything a tool may use. It comes from the session, never from the model:
 * the model cannot name another workspace, and every query starts from `scope`.
 */
export type AssistantContext = {
  db: Db;
  actor: InvoiceActor & { organizationId: string };
  scope: { organizationId: string };
  defaults: DocumentDefaults;
  today: CalendarDate;
  locale: Locale;
  canWrite: boolean;
};

export const loadContext = async (db: Db, actor: AssistantContext["actor"], { locale, canWrite }: Pick<AssistantContext, "locale" | "canWrite">): Promise<AssistantContext> => {
  const defaults = await getDocumentDefaults(db, actor.organizationId);
  return { db, actor, scope: { organizationId: actor.organizationId }, defaults, today: toCalendarDate(new Date(), defaults.timeZone), locale, canWrite };
};

/** A request of the model that cannot be fulfilled; the message goes back to it, so it can correct itself or ask. */
export class ToolError extends Error {}
