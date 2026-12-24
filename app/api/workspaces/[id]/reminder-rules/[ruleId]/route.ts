import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { ReminderRuleUpdateSchema } from "@/lib/reminders/rules";

type Params = { id: string; ruleId: string };
const options = { permission: "manage_workspace", bucket: "reminder-rules", maxRequests: 30, workspaceParam: "id" } as const;

export const PATCH = workspaceRoute<Params>(options, async ({ request, params }) => {
  const input = await readJson(request, ReminderRuleUpdateSchema);
  const { count } = await db.invoiceReminderRule.updateMany({ where: { id: params.ruleId, organizationId: params.id }, data: input });
  if (count !== 1) throw notFoundError("Reminder rule");
  return NextResponse.json({ success: true });
});

export const DELETE = workspaceRoute<Params>(options, async ({ params }) => {
  const { count } = await db.invoiceReminderRule.deleteMany({ where: { id: params.ruleId, organizationId: params.id } });
  if (count !== 1) throw notFoundError("Reminder rule");
  return NextResponse.json({ success: true });
});
