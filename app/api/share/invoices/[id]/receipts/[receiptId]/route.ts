import { assertLink, shareRoute } from "@/lib/api/share-route";
import { appUrl } from "@/lib/app-url";
import { db } from "@/lib/db";
import { verifyInvoiceShareToken } from "@/lib/invoice-delivery";
import { pdfResponse } from "@/lib/invoices/pdf";
import { areReceiptsEnabled } from "@/lib/receipts/guards";
import { generateReceiptPdf } from "@/lib/receipts/pdf";
import { findInvoiceReceipt } from "@/lib/receipts/service";

/** The receipt of a payment on the invoice the link is for. */
export const GET = shareRoute<{ id: string; receiptId: string }>({ bucket: "share-pdf" }, async ({ request, params }) => {
  assertLink(areReceiptsEnabled() && verifyInvoiceShareToken(request.nextUrl.searchParams.get("token"), params.id) !== null, "Receipt");
  const receipt = await findInvoiceReceipt(db, params.receiptId, params.id);
  assertLink(receipt !== null, "Receipt");
  const pdf = await generateReceiptPdf(receipt, appUrl(`/receipts/${receipt.id}/verify?token=${receipt.verifyToken}`));
  return pdfResponse(pdf, `${receipt.receiptNo}.pdf`);
});
