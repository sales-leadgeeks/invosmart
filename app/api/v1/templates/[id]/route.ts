import { fromApiDocument, redenominate } from "@/lib/api-v1/invoices";
import { ApiTemplatePatchSchema, toApiTemplate } from "@/lib/api-v1/resources";
import { apiRoute, readApiJson } from "@/lib/api-v1/route";
import { db } from "@/lib/db";
import { readDocumentContent } from "@/lib/invoices/documents";
import { deleteTemplate, findTemplate, updateTemplate } from "@/lib/invoices/templates";

type Params = { id: string };

export const GET = apiRoute<Params>({ scopes: ["templates:read"], bucket: "templates:detail" }, async ({ params, actor }) => ({
  data: toApiTemplate(await findTemplate(db, actor, params.id)),
}));

export const PATCH = apiRoute<Params>({ scopes: ["templates:write"], bucket: "templates:update" }, async ({ request, params, actor }) => {
  const input = await readApiJson(request, ApiTemplatePatchSchema);
  const existing = await findTemplate(db, actor, params.id);
  const currency = input.currency ?? existing.currency;
  const content = redenominate(readDocumentContent(existing), existing.currency, currency);
  return { data: toApiTemplate(await updateTemplate(db, actor, params.id, { ...content, ...fromApiDocument(input, currency) })) };
});

export const DELETE = apiRoute<Params>({ scopes: ["templates:write"], bucket: "templates:delete" }, async ({ params, actor }) => {
  await deleteTemplate(db, actor, params.id);
  return null;
});
