import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { deleteEndpoint, updateEndpoint, WebhookEndpointSchema } from "@/lib/webhooks/service";

type Params = { id: string; endpointId: string };
const options = { permission: "manage_workspace", bucket: "webhook-endpoints", maxRequests: 30, workspaceParam: "id" } as const;

export const PUT = workspaceRoute<Params>(options, async ({ request, actor, params }) => {
  const input = await readJson(request, WebhookEndpointSchema);
  return NextResponse.json({ data: await updateEndpoint(db, { ...actor, organizationId: params.id }, params.endpointId, input) });
});

export const DELETE = workspaceRoute<Params>(options, async ({ actor, params }) => {
  await deleteEndpoint(db, { ...actor, organizationId: params.id }, params.endpointId);
  return new NextResponse(null, { status: 204 });
});
