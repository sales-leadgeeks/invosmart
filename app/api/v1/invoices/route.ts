import { z } from "zod";

import { fromApiDocument, toApiInvoice } from "@/lib/api-v1/invoices";
import { apiCreateRoute, apiRoute, cursorPage } from "@/lib/api-v1/route";
import { ApiInvoiceCreateSchema } from "@/lib/api-v1/schemas";
import { db } from "@/lib/db";
import { createInvoice } from "@/lib/invoices/service";
import { InvoiceStatusEnum } from "@/lib/schemas";

// Keep below the idempotency claim TTL in lib/api-v1/idempotency.ts.
export const maxDuration = 30;

const FilterSchema = z.object({ status: InvoiceStatusEnum.optional(), q: z.string().trim().max(200).optional() });

export const GET = apiRoute({ scopes: ["invoices:read"], bucket: "invoices:list" }, async ({ query, organizationId }) => {
  const { status, q } = FilterSchema.parse({ status: query.get("status")?.toUpperCase() || undefined, q: query.get("q") || undefined });
  const { rows, meta } = await cursorPage(query, ({ where, ...page }) =>
    db.invoice.findMany({
      where: { AND: [{ organizationId }, where, status ? { status } : {}, q ? { client: { contains: q, mode: "insensitive" } } : {}] },
      ...page,
    }),
  );
  return { data: rows.map(toApiInvoice), meta };
});

export const POST = apiCreateRoute(
  {
    scopes: ["invoices:write"],
    bucket: "invoices:create",
    schema: ApiInvoiceCreateSchema.refine(({ status }) => status === "DRAFT" || status === "SENT", { path: ["status"], message: "Invalid initial invoice status" }),
  },
  async ({ actor }, { status, dueAt, ...input }) =>
    toApiInvoice(
      await createInvoice(db, actor, {
        ...fromApiDocument(input, input.currency),
        status: status === "SENT" ? "SENT" : "DRAFT",
        dueAt: dueAt ?? null,
        // One rate has always been added on top, whatever the workspace does.
        ...(input.taxRate !== undefined && input.taxInclusive === undefined ? { taxInclusive: false } : {}),
      }),
    ),
);
