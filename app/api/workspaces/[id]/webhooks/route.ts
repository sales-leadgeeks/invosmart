import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { createEndpoint, listEndpoints, WebhookEndpointSchema } from "@/lib/webhooks/service";

type Params = { id: string };
const options = { permission: "manage_workspace", bucket: "webhook-endpoints", maxRequests: 30, workspaceParam: "id" } as const;

export const GET = workspaceRoute<Params>(options, async ({ params }) => NextResponse.json({ data: await listEndpoints(db, params.id) }));

/** The answer is the only time the signing secret can be read. */
export const POST = workspaceRoute<Params>(options, async ({ request, actor, params }) => {
  const input = await readJson(request, WebhookEndpointSchema);
  const { endpoint, secret } = await createEndpoint(db, { ...actor, organizationId: params.id }, input);
  return NextResponse.json({ data: { ...endpoint, secret } }, { status: 201 });
});
