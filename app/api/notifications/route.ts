import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { countUnread, listNotifications, markRead, MarkReadSchema } from "@/lib/notifications/service";

/** The member's own notifications of the active workspace, newest first. */
export const GET = workspaceRoute({ permission: "read", bucket: "notifications", maxRequests: 60 }, async ({ request, actor, organizationId }) => {
  if (!organizationId) return NextResponse.json({ data: [], nextCursor: null, unread: 0 });
  const reader = { userId: actor.userId, organizationId };
  const before = request.nextUrl.searchParams.get("before")?.slice(0, 64) || undefined;
  const [{ notifications, nextCursor }, unread] = await Promise.all([listNotifications(db, reader, { before }), countUnread(db, reader)]);
  return NextResponse.json({ data: notifications, nextCursor, unread });
});

/** Marks one notification, or all of them, as read. */
export const PATCH = workspaceRoute({ permission: "read", bucket: "notifications", maxRequests: 60 }, async ({ request, actor, organizationId }) => {
  const input = await readJson(request, MarkReadSchema);
  if (!organizationId) return NextResponse.json({ data: { unread: 0 } });
  const reader = { userId: actor.userId, organizationId };
  await markRead(db, reader, input);
  return NextResponse.json({ data: { unread: await countUnread(db, reader) } });
});
