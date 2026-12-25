import { toApiInvoice } from "@/lib/api-v1/invoices";
import { ApiTemplateUseSchema } from "@/lib/api-v1/resources";
import { apiCreateRoute } from "@/lib/api-v1/route";
import { db } from "@/lib/db";
import { instantiateTemplate } from "@/lib/invoices/templates";

export const maxDuration = 30;

/** Creates a draft invoice from the template. */
export const POST = apiCreateRoute<typeof ApiTemplateUseSchema, { id: string }>(
  { scopes: ["templates:read", "invoices:write"], bucket: "templates:use", schema: ApiTemplateUseSchema },
  async ({ params, actor }, input) => toApiInvoice(await instantiateTemplate(db, actor, params.id, input)),
);
