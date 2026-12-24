import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { ReminderRuleSchema } from "@/lib/reminders/rules";

type Params = { id: string };

export const GET = workspaceRoute<Params>({ permission: "read", bucket: "reminder-rules", maxRequests: 30, workspaceParam: "id" }, async ({ params }) =>
  NextResponse.json({ data: await db.invoiceReminderRule.findMany({ where: { organizationId: params.id }, orderBy: [{ offsetDays: "asc" }, { createdAt: "asc" }] }) }),
);

export const POST = workspaceRoute<Params>({ permission: "manage_workspace", bucket: "reminder-rules", maxRequests: 30, workspaceParam: "id" }, async ({ request, params }) => {
  const input = await readJson(request, ReminderRuleSchema);
  return NextResponse.json({ data: await db.invoiceReminderRule.create({ data: { organizationId: params.id, ...input } }) }, { status: 201 });
});
