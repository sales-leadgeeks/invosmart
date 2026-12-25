import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { loadInvoiceDocument, pdfResponse, renderCreditNotePdf } from "@/lib/invoices/pdf";

export const GET = workspaceRoute<{ id: string; noteId: string }>(
  { permission: "read", bucket: "invoice-pdf" },
  async ({ params, scope }) => {
    const invoice = await loadInvoiceDocument(db, { id: params.id, ...scope });
    const creditNote = invoice ? await db.creditNote.findFirst({ where: { id: params.noteId, invoiceId: invoice.id } }) : null;
    if (!invoice || !creditNote) throw notFoundError("Credit note");
    return pdfResponse(await renderCreditNotePdf(invoice, creditNote), `credit-note-${creditNote.number}.pdf`);
  },
);
