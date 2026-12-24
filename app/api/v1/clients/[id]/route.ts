import { toApiInvoice } from "@/lib/api-v1/invoices";
import { toApiClient } from "@/lib/api-v1/resources";
import { apiRoute, readApiJson } from "@/lib/api-v1/route";
import { ApiClientPatchSchema } from "@/lib/api-v1/schemas";
import { deleteClient, updateClient } from "@/lib/clients/service";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";

type Params = { id: string };

export const GET = apiRoute<Params>({ scopes: ["clients:read"], bucket: "clients:detail" }, async ({ params, organizationId }) => {
  const client = await db.client.findFirst({
    where: { id: params.id, organizationId },
    include: { invoices: { where: { organizationId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 5 } },
  });
  if (!client) throw notFoundError("Client");
  return { data: { ...toApiClient(client), invoices: client.invoices.map(toApiInvoice) } };
});

export const PATCH = apiRoute<Params>({ scopes: ["clients:write"], bucket: "clients:update" }, async ({ request, params, actor }) => ({
  data: toApiClient(await updateClient(db, actor, params.id, await readApiJson(request, ApiClientPatchSchema))),
}));

export const DELETE = apiRoute<Params>({ scopes: ["clients:write"], bucket: "clients:delete" }, async ({ params, actor }) => {
  await deleteClient(db, actor, params.id);
  return null;
});
