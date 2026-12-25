import { assertLink, shareRoute } from "@/lib/api/share-route";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { documentTimeZone } from "@/lib/invoices/issuer";
import { pdfResponse } from "@/lib/invoices/pdf";
import { loadQuoteDocument, renderQuotePdf } from "@/lib/quotes/document";
import { quoteState } from "@/lib/quotes/service";
import { isQuoteToken } from "@/lib/quotes/share";

export const GET = shareRoute<{ id: string }>({ bucket: "share-pdf" }, async ({ request, params }) => {
  assertLink(isQuoteToken(params.id, request.nextUrl.searchParams.get("token")), "Quote");
  const quote = await loadQuoteDocument(db, { id: params.id });
  assertLink(quote !== null && quote.status !== "DRAFT", "Quote");
  const state = quoteState(quote, toCalendarDate(new Date(), documentTimeZone(quote)));
  return pdfResponse(await renderQuotePdf(quote, state), `${quote.number}.pdf`);
});
