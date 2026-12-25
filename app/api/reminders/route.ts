import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { listReminderDeliveries, parseReminderListQuery } from "@/lib/reminders/health";

/** Reminder deliveries of the workspace, with counts per state. */
export const GET = workspaceRoute({ permission: "read", bucket: "reminders" }, async ({ request, organizationId }) => {
  const query = parseReminderListQuery(Object.fromEntries(request.nextUrl.searchParams));
  const { deliveries, counts, pagination } = await listReminderDeliveries(db, organizationId ?? "", query);
  return NextResponse.json({ data: deliveries, counts, pagination });
});
