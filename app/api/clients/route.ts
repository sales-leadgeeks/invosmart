import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { createClient, listClients, parseClientListQuery } from "@/lib/clients/service";
import { db } from "@/lib/db";
import { ClientCreateSchema } from "@/lib/schemas";

/** One page of clients; the parameters are those of /app/clients. `limit` is the older name of `pageSize`. */
export const GET = workspaceRoute({ permission: "read", bucket: "clients" }, async ({ request, scope }) => {
  const { limit, ...params } = Object.fromEntries(request.nextUrl.searchParams);
  const { clients, pagination } = await listClients(db, scope, parseClientListQuery({ pageSize: limit, ...params }, 10));
  return NextResponse.json({ items: clients, pagination });
});

export const POST = workspaceRoute({ permission: "write", bucket: "clients" }, async ({ request, actor }) =>
  NextResponse.json({ data: await createClient(db, actor, await readJson(request, ClientCreateSchema)) }, { status: 201 }),
);
