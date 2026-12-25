import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { deleteReminderRule, ReminderRuleUpdateSchema, updateReminderRule } from "@/lib/reminders/rules";

type Params = { id: string; ruleId: string };
const options = { permission: "manage_workspace", bucket: "reminder-rules", maxRequests: 30, workspaceParam: "id" } as const;

export const PATCH = workspaceRoute<Params>(options, async ({ request, actor, params }) => {
  await updateReminderRule(db, { ...actor, organizationId: params.id }, params.ruleId, await readJson(request, ReminderRuleUpdateSchema));
  return NextResponse.json({ success: true });
});

export const DELETE = workspaceRoute<Params>(options, async ({ actor, params }) => {
  await deleteReminderRule(db, { ...actor, organizationId: params.id }, params.ruleId);
  return NextResponse.json({ success: true });
});
