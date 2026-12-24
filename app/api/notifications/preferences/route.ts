import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { getMuted, PreferencesSchema, setMuted } from "@/lib/notifications/service";

/** The member's own choice; it applies in all of their workspaces. */
export const GET = workspaceRoute({ permission: "read", bucket: "notification-preferences" }, async ({ actor }) =>
  NextResponse.json({ data: { muted: await getMuted(db, actor.userId) } }),
);

export const PUT = workspaceRoute({ permission: "read", bucket: "notification-preferences" }, async ({ request, actor }) => {
  const { muted } = await readJson(request, PreferencesSchema);
  await setMuted(db, actor.userId, muted);
  return NextResponse.json({ data: { muted } });
});
