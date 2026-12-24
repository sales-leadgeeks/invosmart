import { NextResponse } from "next/server";
import { z } from "zod";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";

type Params = { id: string; endpointId: string };
const options = { permission: "manage_workspace", bucket: "notification-endpoints", maxRequests: 30, workspaceParam: "id" } as const;

export const PATCH = workspaceRoute<Params>(options, async ({ request, params }) => {
  const data = await readJson(request, z.object({ enabled: z.boolean() }));
  const { count } = await db.workspaceNotificationEndpoint.updateMany({ where: { id: params.endpointId, organizationId: params.id }, data });
  if (count === 0) throw notFoundError("Notification endpoint");
  return NextResponse.json({ success: true });
});

export const DELETE = workspaceRoute<Params>(options, async ({ params }) => {
  const { count } = await db.workspaceNotificationEndpoint.deleteMany({ where: { id: params.endpointId, organizationId: params.id } });
  if (count === 0) throw notFoundError("Notification endpoint");
  return NextResponse.json({ success: true });
});
