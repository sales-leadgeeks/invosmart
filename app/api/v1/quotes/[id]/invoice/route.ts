import { toApiInvoice } from "@/lib/api-v1/invoices";
import { apiRoute } from "@/lib/api-v1/route";
import { db } from "@/lib/db";
import { convertQuote } from "@/lib/quotes/service";

/** Makes the draft invoice of an accepted quote. Needs no Idempotency-Key: a quote has one invoice. */
export const POST = apiRoute<{ id: string }>({ scopes: ["quotes:write", "invoices:write"], bucket: "quotes:convert" }, async ({ params, actor }) => {
  const { invoice, created } = await convertQuote(db, actor, params.id);
  return { data: toApiInvoice(invoice), status: created ? 201 : 200 };
});
