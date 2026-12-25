import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { retryReminders } from "@/lib/reminders/health";

export const POST = workspaceRoute<{ deliveryId: string }>({ permission: "write", bucket: "reminders-retry" }, async ({ actor, params }) =>
  NextResponse.json({ data: { queued: await retryReminders(db, actor, params.deliveryId) } }),
);
