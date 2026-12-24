import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { redeliver } from "@/lib/webhooks/service";

export const POST = workspaceRoute<{ id: string; endpointId: string; deliveryId: string }>(
  { permission: "manage_workspace", bucket: "webhook-endpoints", maxRequests: 30, workspaceParam: "id" },
  async ({ actor, params }) => {
    await redeliver(db, { ...actor, organizationId: params.id }, params.endpointId, params.deliveryId);
    return new NextResponse(null, { status: 204 });
  },
);
