import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { queueTestEvent } from "@/lib/webhooks/service";

export const POST = workspaceRoute<{ id: string; endpointId: string }>(
  { permission: "manage_workspace", bucket: "webhook-endpoints", maxRequests: 30, workspaceParam: "id" },
  async ({ actor, params }) =>
    NextResponse.json({ data: await queueTestEvent(db, { ...actor, organizationId: params.id }, params.endpointId) }, { status: 202 }),
);
