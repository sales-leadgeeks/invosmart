import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { countUnread } from "@/lib/notifications/service";

/** Polled by open tabs (components/notifications/NotificationBell.tsx), so it stays one indexed count. */
export const GET = workspaceRoute({ permission: "read", bucket: "notifications-unread", maxRequests: 60 }, async ({ actor, organizationId }) =>
  NextResponse.json({ data: { unread: organizationId ? await countUnread(db, { userId: actor.userId, organizationId }) : 0 } }),
);
