import { z } from "zod";

import { toApiRevenue } from "@/lib/api-v1/invoices";
import { toApiClient } from "@/lib/api-v1/resources";
import { apiCreateRoute, apiRoute, cursorPage } from "@/lib/api-v1/route";
import { ApiClientCreateSchema } from "@/lib/api-v1/schemas";
import { createClient } from "@/lib/clients/service";
import { db } from "@/lib/db";
import { paidRevenueByClient } from "@/lib/invoices/revenue";

// Keep below the idempotency claim TTL in lib/api-v1/idempotency.ts.
export const maxDuration = 30;

const SearchSchema = z.string().trim().max(200, "q must be 200 characters or fewer");

export const GET = apiRoute({ scopes: ["clients:read"], bucket: "clients:list" }, async ({ query, organizationId }) => {
  const q = SearchSchema.parse(query.get("q") ?? "");
  const { rows, meta } = await cursorPage(query, ({ where, ...page }) =>
    db.client.findMany({
      where: { AND: [{ organizationId }, where, q ? { name: { contains: q, mode: "insensitive" } } : {}] },
      ...page,
      include: { _count: { select: { invoices: true } } },
    }),
  );
  const revenue = await paidRevenueByClient(db, { organizationId }, rows.map(({ id }) => id));
  return {
    data: rows.map((client) => ({ ...toApiClient(client), invoiceCount: client._count.invoices, ...toApiRevenue(revenue.get(client.id) ?? [], client.currency) })),
    meta,
  };
});

export const POST = apiCreateRoute({ scopes: ["clients:write"], bucket: "clients:create", schema: ApiClientCreateSchema }, async ({ actor }, input) =>
  toApiClient(await createClient(db, actor, input)),
);
