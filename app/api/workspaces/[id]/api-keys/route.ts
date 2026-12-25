import { NextResponse } from "next/server";
import { z } from "zod";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { apiKeyFields, createApiKeyCredentials } from "@/lib/api-keys";
import { API_KEY_SCOPES, DEFAULT_API_KEY_SCOPES } from "@/lib/api-scopes";
import { logAuditEvent } from "@/lib/audit/auditLogger";
import { db } from "@/lib/db";

type Params = { id: string };
const options = { permission: "manage_workspace", bucket: "api-keys", maxRequests: 30, workspaceParam: "id" } as const;

const CreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  scopes: z
    .array(z.enum(API_KEY_SCOPES))
    .min(1)
    .refine((scopes) => new Set(scopes).size === scopes.length, "Scopes must be unique")
    .default([...DEFAULT_API_KEY_SCOPES]),
  expiresAt: z.coerce
    .date()
    .refine((date) => date.getTime() > Date.now(), "Expiration must be in the future")
    .nullish(),
});

export const GET = workspaceRoute<Params>(options, async ({ params }) =>
  NextResponse.json({
    data: await db.apiKey.findMany({ where: { organizationId: params.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100, select: apiKeyFields }),
  }),
);

/** The answer is the only time the token can be read; the database and the audit log never hold it. */
export const POST = workspaceRoute<Params>(options, async ({ request, actor, params }) => {
  const { name, scopes, expiresAt } = await readJson(request, CreateSchema);
  const { token, prefix, secretHash } = createApiKeyCredentials();
  const key = await db.apiKey.create({
    data: { organizationId: params.id, createdById: actor.userId, name, prefix, secretHash, scopes, expiresAt: expiresAt ?? null },
    select: apiKeyFields,
  });
  void logAuditEvent({
    tenantId: params.id,
    userId: actor.userId,
    action: "API_KEY_CREATE",
    entity: "ApiKey",
    entityId: key.id,
    ipAddress: actor.ipAddress,
    details: { name, prefix, scopes, expiresAt: key.expiresAt },
  });
  return NextResponse.json({ data: { ...key, token } }, { status: 201 });
});
