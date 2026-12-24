import { toApiReminderRule } from "@/lib/api-v1/resources";
import { apiCreateRoute, apiRoute, cursorPage } from "@/lib/api-v1/route";
import { db } from "@/lib/db";
import { createReminderRule, ReminderRuleSchema } from "@/lib/reminders/rules";

export const maxDuration = 30;

export const GET = apiRoute({ scopes: ["reminders:read"], bucket: "reminder-rules:list" }, async ({ query, organizationId }) => {
  const { rows, meta } = await cursorPage(query, ({ where, ...page }) => db.invoiceReminderRule.findMany({ where: { AND: [{ organizationId }, where] }, ...page }));
  return { data: rows.map(toApiReminderRule), meta };
});

export const POST = apiCreateRoute({ scopes: ["reminders:write"], bucket: "reminder-rules:create", schema: ReminderRuleSchema }, async ({ actor }, input) =>
  toApiReminderRule(await createReminderRule(db, actor, input)),
);
