import { workspaceRoute } from "@/lib/api/workspace-route";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { documentTimeZone } from "@/lib/invoices/issuer";
import { pdfResponse } from "@/lib/invoices/pdf";
import { loadQuoteDocument, renderQuotePdf } from "@/lib/quotes/document";
import { quoteState } from "@/lib/quotes/service";

export const GET = workspaceRoute<{ id: string }>({ permission: "read", bucket: "quote-pdf" }, async ({ params, organizationId }) => {
  const quote = organizationId ? await loadQuoteDocument(db, { id: params.id, organizationId }) : null;
  if (!quote) throw notFoundError("Quote");
  const state = quoteState(quote, toCalendarDate(new Date(), documentTimeZone(quote)));
  return pdfResponse(await renderQuotePdf(quote, state), `${quote.number}.pdf`);
});
