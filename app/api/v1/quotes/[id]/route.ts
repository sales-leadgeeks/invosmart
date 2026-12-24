import { fromApiDocument, redenominate } from "@/lib/api-v1/invoices";
import { ApiQuotePatchSchema, toApiQuote } from "@/lib/api-v1/resources";
import { apiRoute, readApiJson } from "@/lib/api-v1/route";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { readDocumentContent } from "@/lib/invoices/documents";
import { deleteQuote, QuoteInputSchema, quoteState, updateQuote } from "@/lib/quotes/service";
import { getDocumentDefaults } from "@/lib/tax";

type Params = { id: string };

const read = async (id: string, organizationId: string) => {
  const [quote, { timeZone }] = await Promise.all([
    db.quote.findFirst({ where: { id, organizationId }, include: { invoice: { select: { id: true } } } }),
    getDocumentDefaults(db, organizationId),
  ]);
  if (!quote) throw notFoundError("Quote");
  return { quote, data: toApiQuote(quote, quoteState(quote, toCalendarDate(new Date(), timeZone))) };
};

export const GET = apiRoute<Params>({ scopes: ["quotes:read"], bucket: "quotes:detail" }, async ({ params, organizationId }) => ({
  data: (await read(params.id, organizationId)).data,
}));

export const PATCH = apiRoute<Params>({ scopes: ["quotes:write"], bucket: "quotes:update" }, async ({ request, params, organizationId, actor }) => {
  const input = await readApiJson(request, ApiQuotePatchSchema);
  const { quote } = await read(params.id, organizationId);
  const currency = input.currency ?? quote.currency;
  const content = readDocumentContent(quote);
  await updateQuote(
    db,
    actor,
    params.id,
    QuoteInputSchema.parse({
      ...content,
      ...redenominate(content, quote.currency, currency),
      client: quote.client,
      clientId: quote.clientId,
      notes: quote.notes,
      issuedOn: quote.issuedOn,
      validUntil: quote.validUntil,
      ...fromApiDocument(input, currency),
    }),
  );
  return { data: (await read(params.id, organizationId)).data };
});

export const DELETE = apiRoute<Params>({ scopes: ["quotes:write"], bucket: "quotes:delete" }, async ({ params, actor }) => {
  await deleteQuote(db, actor, params.id);
  return null;
});
