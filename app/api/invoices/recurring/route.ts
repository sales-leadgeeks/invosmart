import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { createRecurring, listRecurring, parseRecurringListQuery, RecurringInputSchema } from "@/lib/recurring/service";

export const GET = workspaceRoute({ permission: "read", bucket: "recurring" }, async ({ request, organizationId }) => {
  const query = parseRecurringListQuery(Object.fromEntries(request.nextUrl.searchParams));
  const { schedules, pagination } = await listRecurring(db, organizationId ?? "", query);
  return NextResponse.json({ data: schedules, pagination });
});

export const POST = workspaceRoute({ permission: "write", bucket: "recurring" }, async ({ request, actor }) =>
  NextResponse.json({ data: await createRecurring(db, actor, await readJson(request, RecurringInputSchema)) }, { status: 201 }),
);
