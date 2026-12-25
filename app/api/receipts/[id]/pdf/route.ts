import { workspaceRoute } from "@/lib/api/workspace-route";
import { appUrl } from "@/lib/app-url";
import { db } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { areReceiptsEnabled } from "@/lib/receipts/guards";
import { generateReceiptPdf } from "@/lib/receipts/pdf";
import { getReceipt, logAudit } from "@/lib/receipts/service";

export const GET = workspaceRoute<{ id: string }>({ permission: "read", bucket: "receipts" }, async ({ params, actor, email }) => {
  if (!areReceiptsEnabled()) throw new DomainError("RECEIPTS_DISABLED", "Receipts are turned off", 403);
  const receipt = await getReceipt(db, params.id, actor.organizationId);
  if (!receipt || (!actor.organizationId && receipt.payment.invoice.userId !== actor.userId)) throw notFoundError("Receipt");

  const pdf = await generateReceiptPdf(receipt, appUrl(`/receipts/${receipt.id}/verify?token=${receipt.verifyToken}`));
  await logAudit(db, receipt.id, "PDF_GENERATED", email ?? actor.userId, { size: pdf.length });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="receipt-${receipt.receiptNo}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
});
