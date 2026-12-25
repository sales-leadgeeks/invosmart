import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { retryReminders } from "@/lib/reminders/health";

/** Queues every failed reminder of the workspace again. */
export const POST = workspaceRoute({ permission: "write", bucket: "reminders-retry" }, async ({ actor }) =>
  NextResponse.json({ data: { queued: await retryReminders(db, actor) } }),
);
