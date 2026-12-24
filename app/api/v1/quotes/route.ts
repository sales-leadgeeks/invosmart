import { fromApiDocument } from "@/lib/api-v1/invoices";
import { ApiQuoteCreateSchema, toApiQuote } from "@/lib/api-v1/resources";
import { apiCreateRoute, apiRoute, cursorPage } from "@/lib/api-v1/route";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { createQuote, QuoteInputSchema, quoteState, QUOTE_STATES, quoteStateWhere, type QuoteState } from "@/lib/quotes/service";
import { getDocumentDefaults } from "@/lib/tax";

export const maxDuration = 30;

const today = async (organizationId: string) => toCalendarDate(new Date(), (await getDocumentDefaults(db, organizationId)).timeZone);

export const GET = apiRoute({ scopes: ["quotes:read"], bucket: "quotes:list" }, async ({ query, organizationId }) => {
  const status = query.get("status")?.toUpperCase() as QuoteState | undefined;
  if (status && !QUOTE_STATES.includes(status)) throw new DomainError("INVALID_STATUS", `status must be one of ${QUOTE_STATES.join(", ")}`);
  const date = await today(organizationId);
  const { rows, meta } = await cursorPage(query, ({ where, ...page }) =>
    db.quote.findMany({
      where: { AND: [{ organizationId }, where, status ? quoteStateWhere(status, date) : {}] },
      ...page,
      include: { invoice: { select: { id: true } } },
    }),
  );
  return { data: rows.map((quote) => toApiQuote(quote, quoteState(quote, date))), meta };
});

export const POST = apiCreateRoute({ scopes: ["quotes:write"], bucket: "quotes:create", schema: ApiQuoteCreateSchema }, async ({ actor, organizationId }, input) => {
  const date = await today(organizationId);
  const quote = await createQuote(db, actor, QuoteInputSchema.parse({ issuedOn: date, ...fromApiDocument(input, input.currency) }));
  return toApiQuote(quote, quoteState(quote, date));
});
