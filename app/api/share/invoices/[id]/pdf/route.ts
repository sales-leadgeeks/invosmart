import { assertLink, shareRoute } from "@/lib/api/share-route";
import { db } from "@/lib/db";
import { verifyInvoiceShareToken } from "@/lib/invoice-delivery";
import { loadInvoiceDocument, pdfResponse, renderInvoicePdf } from "@/lib/invoices/pdf";

export const GET = shareRoute<{ id: string }>({ bucket: "share-pdf" }, async ({ request, params }) => {
  assertLink(verifyInvoiceShareToken(request.nextUrl.searchParams.get("token"), params.id) !== null, "Invoice");
  const invoice = await loadInvoiceDocument(db, { id: params.id });
  assertLink(invoice !== null, "Invoice");
  return pdfResponse(await renderInvoicePdf(invoice), `${invoice.number}.pdf`);
});
