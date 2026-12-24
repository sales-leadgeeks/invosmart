import { fromApiDocument } from "@/lib/api-v1/invoices";
import { ApiRecurringCreateSchema, toApiRecurring } from "@/lib/api-v1/resources";
import { apiCreateRoute, apiRoute, cursorPage } from "@/lib/api-v1/route";
import { db } from "@/lib/db";
import { createRecurring, RecurringInputSchema } from "@/lib/recurring/service";

export const maxDuration = 30;

export const GET = apiRoute({ scopes: ["recurring:read"], bucket: "recurring:list" }, async ({ query, organizationId }) => {
  const { rows, meta } = await cursorPage(query, ({ where, ...page }) => db.recurringInvoice.findMany({ where: { AND: [{ organizationId }, where] }, ...page }));
  return { data: rows.map(toApiRecurring), meta };
});

export const POST = apiCreateRoute({ scopes: ["recurring:write"], bucket: "recurring:create", schema: ApiRecurringCreateSchema }, async ({ actor }, input) =>
  toApiRecurring(await createRecurring(db, actor, RecurringInputSchema.parse(fromApiDocument(input, input.currency)))),
);
