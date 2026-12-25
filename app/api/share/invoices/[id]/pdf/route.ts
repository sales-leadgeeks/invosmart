import { assertLink, shareRoute } from "@/lib/api/share-route";
import { db } from "@/lib/db";
import { verifyInvoiceShareToken } from "@/lib/invoice-delivery";
import { loadSharedInvoice, pdfResponse, renderInvoicePdf } from "@/lib/invoices/pdf";

export const GET = shareRoute<{ id: string }>({ bucket: "share-pdf" }, async ({ request, params }) => {
  assertLink(verifyInvoiceShareToken(request.nextUrl.searchParams.get("token"), params.id) !== null, "Invoice");
  const invoice = await loadSharedInvoice(db, params.id);
  assertLink(invoice !== null, "Invoice");
  return pdfResponse(await renderInvoicePdf(invoice), `${invoice.number}.pdf`);
});
