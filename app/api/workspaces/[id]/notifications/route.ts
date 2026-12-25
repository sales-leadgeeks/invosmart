import { NextResponse } from "next/server";
import { z } from "zod";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { encryptWorkspaceSecret } from "@/lib/team/secrets";
import { isValidSlackWebhookUrl } from "@/lib/team/slack";
import { isWebhookStorageConfigured } from "@/lib/webhooks/service";

type Params = { id: string };
const options = { permission: "manage_workspace", bucket: "notification-endpoints", maxRequests: 30, workspaceParam: "id" } as const;
/** Everything except the address, which lets anyone post to the channel. */
const select = { id: true, type: true, enabled: true, createdAt: true, updatedAt: true } as const;

const EndpointSchema = z.object({
  type: z.literal("SLACK"),
  webhookUrl: z.string().max(500).refine(isValidSlackWebhookUrl, "A valid Slack incoming webhook is required"),
  enabled: z.boolean().default(true),
});

export const GET = workspaceRoute<Params>(options, async ({ params }) =>
  NextResponse.json({ data: await db.workspaceNotificationEndpoint.findMany({ where: { organizationId: params.id }, select, orderBy: { createdAt: "asc" } }) }),
);

/** Sets the channel of the workspace; there is one per kind. */
export const POST = workspaceRoute<Params>(options, async ({ request, params }) => {
  const { type, webhookUrl, enabled } = await readJson(request, EndpointSchema);
  if (!isWebhookStorageConfigured()) throw new DomainError("ENCRYPTION_NOT_CONFIGURED", "Notification encryption is not configured", 503);
  const values = { secretCiphertext: encryptWorkspaceSecret(webhookUrl), enabled };
  const endpoint = await db.workspaceNotificationEndpoint.upsert({
    where: { organizationId_type: { organizationId: params.id, type } },
    create: { organizationId: params.id, type, ...values },
    update: values,
    select,
  });
  return NextResponse.json({ data: endpoint });
});
