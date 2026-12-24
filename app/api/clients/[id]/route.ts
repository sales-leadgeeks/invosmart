import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { deleteClient, updateClient } from "@/lib/clients/service";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { ClientCreateSchema } from "@/lib/schemas";

type Params = { id: string };

export const GET = workspaceRoute<Params>({ permission: "read", bucket: "client_id" }, async ({ params, scope }) => {
  const client = await db.client.findFirst({
    where: { id: params.id, ...scope },
    include: { invoices: { where: scope, orderBy: { createdAt: "desc" }, take: 5 } },
  });
  if (!client) throw notFoundError("Client");
  return NextResponse.json({ data: client });
});

export const PUT = workspaceRoute<Params>({ permission: "write", bucket: "client_id" }, async ({ request, params, actor }) =>
  NextResponse.json({ data: await updateClient(db, actor, params.id, await readJson(request, ClientCreateSchema)) }),
);

export const DELETE = workspaceRoute<Params>({ permission: "write", bucket: "client_id" }, async ({ params, actor }) => {
  await deleteClient(db, actor, params.id);
  return NextResponse.json({ success: true });
});
