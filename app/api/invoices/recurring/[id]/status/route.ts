import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { RecurringStatusSchema, setRecurringStatus } from "@/lib/recurring/service";

/** Pauses or resumes a schedule. */
export const PATCH = workspaceRoute<{ id: string }>({ permission: "write", bucket: "recurring" }, async ({ request, actor, params }) => {
  const { status } = await readJson(request, RecurringStatusSchema);
  return NextResponse.json({ data: await setRecurringStatus(db, actor, params.id, status) });
});
