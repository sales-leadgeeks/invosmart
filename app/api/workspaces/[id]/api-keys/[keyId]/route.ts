import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { apiKeyFields } from "@/lib/api-keys";
import { logAuditEvent } from "@/lib/audit/auditLogger";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";

type Params = { id: string; keyId: string };
const options = { permission: "manage_workspace", bucket: "api-keys", maxRequests: 30, workspaceParam: "id" } as const;

const find = async ({ id, keyId }: Params) => {
  const key = await db.apiKey.findFirst({ where: { id: keyId, organizationId: id }, select: apiKeyFields });
  if (!key) throw notFoundError("API key");
  return key;
};

export const GET = workspaceRoute<Params>(options, async ({ params }) => NextResponse.json({ data: await find(params) }));

/** Revokes the key. The row stays for the audit history. */
export const DELETE = workspaceRoute<Params>(options, async ({ actor, params }) => {
  const existing = await find(params);
  if (existing.revokedAt) return NextResponse.json({ data: existing });
  const key = await db.apiKey.update({ where: { id: existing.id }, data: { revokedAt: new Date() }, select: apiKeyFields });
  void logAuditEvent({
    tenantId: params.id,
    userId: actor.userId,
    action: "API_KEY_REVOKE",
    entity: "ApiKey",
    entityId: key.id,
    ipAddress: actor.ipAddress,
    details: { prefix: key.prefix },
  });
  return NextResponse.json({ data: key });
});
