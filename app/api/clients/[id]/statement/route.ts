import { workspaceRoute } from "@/lib/api/workspace-route";
import { loadPortalClient } from "@/lib/clients/portal";
import { statementResponse } from "@/lib/clients/statement-response";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";

export const GET = workspaceRoute<{ id: string }>({ permission: "read", bucket: "client-statement" }, async ({ request, params, scope }) => {
  const client = await loadPortalClient(db, { id: params.id, ...scope });
  if (!client) throw notFoundError("Client");
  return statementResponse(db, client, request.nextUrl.searchParams);
});
