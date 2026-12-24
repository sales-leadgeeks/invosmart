import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { listDeliveries } from "@/lib/webhooks/service";

/** The last 50 deliveries, newest first. */
export const GET = workspaceRoute<{ id: string; endpointId: string }>(
  { permission: "manage_workspace", bucket: "webhook-endpoints", maxRequests: 30, workspaceParam: "id" },
  async ({ params }) => NextResponse.json({ data: await listDeliveries(db, params.id, params.endpointId) }),
);
