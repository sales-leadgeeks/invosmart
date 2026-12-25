import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { rotateSecret } from "@/lib/webhooks/service";

/** Creates a new signing secret; the old one keeps working for a day. */
export const POST = workspaceRoute<{ id: string; endpointId: string }>(
  { permission: "manage_workspace", bucket: "webhook-endpoints", maxRequests: 30, workspaceParam: "id" },
  async ({ actor, params }) => {
    const { endpoint, secret } = await rotateSecret(db, { ...actor, organizationId: params.id }, params.endpointId);
    return NextResponse.json({ data: { ...endpoint, secret } });
  },
);
