import { toApiReminder } from "@/lib/api-v1/resources";
import { apiRoute, cursorPage } from "@/lib/api-v1/route";
import { db } from "@/lib/db";
import { reminderDeliveryFields } from "@/lib/reminders/health";

/** Reminders that were sent, failed or wait to be sent. */
export const GET = apiRoute({ scopes: ["reminders:read"], bucket: "reminders:list" }, async ({ query, organizationId }) => {
  const invoiceId = query.get("invoiceId")?.slice(0, 64);
  const { rows, meta } = await cursorPage(query, ({ where, ...page }) =>
    db.invoiceReminderDelivery.findMany({
      where: { AND: [{ occurrence: { organizationId, ...(invoiceId ? { invoiceId } : {}) } }, where] },
      ...page,
      select: { ...reminderDeliveryFields, createdAt: true },
    }),
  );
  return { data: rows.map(toApiReminder), meta };
});
