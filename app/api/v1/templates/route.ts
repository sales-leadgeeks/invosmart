import { fromApiDocument } from "@/lib/api-v1/invoices";
import { ApiTemplateCreateSchema, toApiTemplate } from "@/lib/api-v1/resources";
import { apiCreateRoute, apiRoute, cursorPage } from "@/lib/api-v1/route";
import { db } from "@/lib/db";
import { createTemplate } from "@/lib/invoices/templates";

export const maxDuration = 30;

export const GET = apiRoute({ scopes: ["templates:read"], bucket: "templates:list" }, async ({ query, organizationId }) => {
  const { rows, meta } = await cursorPage(query, ({ where, ...page }) => db.invoiceTemplate.findMany({ where: { AND: [{ organizationId }, where] }, ...page }));
  return { data: rows.map(toApiTemplate), meta };
});

export const POST = apiCreateRoute({ scopes: ["templates:write"], bucket: "templates:create", schema: ApiTemplateCreateSchema }, async ({ actor }, input) =>
  toApiTemplate(await createTemplate(db, actor, fromApiDocument(input, input.currency))),
);
