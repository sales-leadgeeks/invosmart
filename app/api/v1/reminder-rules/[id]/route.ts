import { toApiReminderRule } from "@/lib/api-v1/resources";
import { apiRoute, readApiJson } from "@/lib/api-v1/route";
import { db } from "@/lib/db";
import { deleteReminderRule, ReminderRuleUpdateSchema, updateReminderRule } from "@/lib/reminders/rules";

type Params = { id: string };

export const PATCH = apiRoute<Params>({ scopes: ["reminders:write"], bucket: "reminder-rules:update" }, async ({ request, params, actor }) => ({
  data: toApiReminderRule(await updateReminderRule(db, actor, params.id, await readApiJson(request, ReminderRuleUpdateSchema))),
}));

export const DELETE = apiRoute<Params>({ scopes: ["reminders:write"], bucket: "reminder-rules:delete" }, async ({ params, actor }) => {
  await deleteReminderRule(db, actor, params.id);
  return null;
});
