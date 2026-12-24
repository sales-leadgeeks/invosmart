import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { loadInvoiceDocument, pdfResponse, renderInvoicePdf } from "@/lib/invoices/pdf";
import { captureServerEvent } from "@/lib/server-telemetry";
import { withSpan } from "@/lib/tracing";
import { withTiming } from "@/middleware/withTiming";

const getInvoicePdf = workspaceRoute<{ id: string }>(
  { permission: "read", bucket: "invoice-pdf" },
  async ({ params, scope, actor }) => {
    const invoice = await loadInvoiceDocument(db, { id: params.id, ...scope });
    if (!invoice) throw notFoundError("Invoice");
    const pdf = await renderInvoicePdf(invoice);
    void captureServerEvent("invoice_pdf_generated", { invoiceId: invoice.id, userId: actor.userId });
    return pdfResponse(pdf, `invoice-${invoice.number}.pdf`);
  },
);

export const GET = withTiming(
  withSpan("api.invoices.pdf", getInvoicePdf, { op: "http.server", attributes: { "api.operation": "invoice_pdf" } }),
  { metricName: "api_invoices_pdf_latency" },
);
