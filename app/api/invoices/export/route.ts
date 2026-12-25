import { AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import { workspaceRoute } from "@/lib/api/workspace-route";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { getRequestI18n } from "@/lib/i18n/request";
import { invoiceSheet } from "@/lib/invoices/export";
import { invoiceListWhere, parseInvoiceListQuery } from "@/lib/invoices/list";
import { InvoiceStatusEnum } from "@/lib/schemas";
import { parseSpreadsheetFormat, spreadsheetResponse } from "@/lib/spreadsheet/response";
import { getDocumentDefaults } from "@/lib/tax";
import { withSpan } from "@/lib/tracing";
import { withTiming } from "@/middleware/withTiming";

export const maxDuration = 60;

/** The invoice list as .xlsx or .csv (the default), with the filters and order of the page. */
const exportInvoices = workspaceRoute({ permission: "read", bucket: "export" }, async ({ request, scope, organizationId, actor }) => {
  const params = request.nextUrl.searchParams;
  const format = parseSpreadsheetFormat(params.get("format"), "csv");
  const status = params.get("status")?.toUpperCase();
  if (status && status !== "ALL" && !InvoiceStatusEnum.safeParse(status).success) {
    throw new DomainError("INVALID_STATUS_FILTER", "Invalid status filter");
  }

  const query = parseInvoiceListQuery(Object.fromEntries(params));
  const { timeZone } = await getDocumentDefaults(db, organizationId);
  const { t } = getRequestI18n(request, timeZone);
  const { count, response } = await db.$transaction(
    async (tx) => ({
      count: await tx.invoice.count({ where: invoiceListWhere(scope, query, timeZone) }),
      response: await spreadsheetResponse(format, `invoices-export-${toCalendarDate(new Date(), timeZone)}`, [
        invoiceSheet(tx, { scope, query, timeZone, t }),
      ]),
    }),
    { isolationLevel: "RepeatableRead", timeout: maxDuration * 1_000 },
  );
  void logAuditEvent({
    tenantId: organizationId,
    userId: actor.userId,
    action: "INVOICE_EXPORT",
    entity: AuditEntity.INVOICE,
    details: { format, statusFilter: query.status ?? "ALL", count },
    ipAddress: actor.ipAddress,
  });
  return response;
});

export const GET = withTiming(
  withSpan("api.invoices.export", exportInvoices, {
    op: "http.server",
    attributes: { "api.operation": "export_invoices" },
  }),
  { metricName: "api_invoices_export_get_latency" },
);
