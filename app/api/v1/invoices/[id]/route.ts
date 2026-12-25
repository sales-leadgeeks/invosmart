import { fromApiDocument, redenominate, toApiInvoice } from "@/lib/api-v1/invoices";
import { apiRoute, readApiJson } from "@/lib/api-v1/route";
import { ApiInvoicePatchSchema } from "@/lib/api-v1/schemas";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { readDocumentContent } from "@/lib/invoices/documents";
import { deleteInvoice, updateInvoice } from "@/lib/invoices/service";

type Params = { id: string };

const find = async (id: string, organizationId: string) => {
  const invoice = await db.invoice.findFirst({ where: { id, organizationId } });
  if (!invoice) throw notFoundError("Invoice");
  return invoice;
};

export const GET = apiRoute<Params>({ scopes: ["invoices:read"], bucket: "invoices:detail" }, async ({ params, organizationId }) => ({
  data: toApiInvoice(await find(params.id, organizationId)),
}));

export const PATCH = apiRoute<Params>({ scopes: ["invoices:write"], bucket: "invoices:update" }, async ({ request, params, organizationId, actor }) => {
  const { issuedAt, status, dueAt, ...input } = await readApiJson(request, ApiInvoicePatchSchema);
  const existing = await find(params.id, organizationId);
  const currency = input.currency ?? existing.currency;
  const updated = await updateInvoice(db, actor, params.id, {
    ...redenominate(readDocumentContent(existing), existing.currency, currency),
    ...fromApiDocument(input, currency),
    ...(status === undefined ? {} : { status }),
    ...(dueAt === undefined ? {} : { dueAt }),
    ...(issuedAt === undefined ? {} : { issuedAt: new Date(issuedAt) }),
    ...(input.taxRate !== undefined && input.taxInclusive === undefined ? { taxInclusive: false } : {}),
    // v1 has always allowed changes to an issued invoice; the reason makes them visible.
    revisionReason: "Changed through the API",
  });
  return { data: toApiInvoice(updated) };
});

export const DELETE = apiRoute<Params>({ scopes: ["invoices:write"], bucket: "invoices:delete" }, async ({ params, actor }) => {
  await deleteInvoice(db, actor, params.id);
  return null;
});
