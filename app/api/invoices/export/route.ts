import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/lib/db";
import { invoiceListWhere, invoiceOrderBy, parseInvoiceListQuery } from "@/lib/invoices/list";
import { InvoiceStatusEnum } from "@/lib/schemas";
import { getDocumentDefaults } from "@/lib/tax";
import { toMajorUnits } from "@/lib/money";
import { enforceHttps } from "@/lib/security";
import { rateLimit } from "@/lib/rate-limit";
import { authOptions } from "@/server/auth";
import { withTiming } from "@/middleware/withTiming";
import { withSpan } from "@/lib/tracing";
import { logAuditEvent, AuditEntity, getClientIp } from "@/lib/audit/auditLogger";
import { exportToCSV, exportToXLSX, formatDateForExport, type InvoiceExportData } from "@/lib/export-utils";
import {
  canReadWorkspace,
  resolveWorkspaceContextForRequest,
  workspaceScope,
} from "@/lib/workspaces";

const unauthorized = () =>
  NextResponse.json({ error: "Unauthorized" }, { status: 401 });

const forbidden = () =>
  NextResponse.json({ error: "Workspace access denied" }, { status: 403 });

const invalidRequest = (message: string) =>
  NextResponse.json({ error: message }, { status: 400 });

const handleExport = async (request: NextRequest) => {
  const httpsCheck = enforceHttps(request);
  if (httpsCheck) {
    return httpsCheck;
  }

  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return unauthorized();
  }

  const limited = await rateLimit(request, "export", { userId: session.user.id });
  if (limited) return limited;

  const workspace = await resolveWorkspaceContextForRequest(request, session);
  if (!workspace || !canReadWorkspace(workspace)) {
    return forbidden();
  }
  const scope = workspaceScope(workspace);

  const searchParams = request.nextUrl?.searchParams ?? new URL(request.url).searchParams;

  const formatParam = (searchParams?.get("format") || "csv").toLowerCase();
  if (formatParam !== "csv" && formatParam !== "xlsx") {
    return invalidRequest("Invalid format. Supported formats: csv, xlsx");
  }

  const status = searchParams.get("status");
  if (status && status.toUpperCase() !== "ALL" && !InvoiceStatusEnum.safeParse(status.toUpperCase()).success) {
    return invalidRequest("Invalid status filter");
  }

  // The same filters and order as the list the export button is on.
  const query = parseInvoiceListQuery(Object.fromEntries(searchParams));
  const { timeZone } = await getDocumentDefaults(db, workspace.organizationId);
  const invoices = await db.invoice.findMany({
    where: invoiceListWhere(scope, query, timeZone),
    orderBy: invoiceOrderBy(query),
  });

  const exportData: InvoiceExportData[] = invoices.map((inv) => ({
    number: inv.number,
    client: inv.client,
    status: inv.status,
    issuedAt: inv.issuedAt,
    dueAt: inv.dueAt,
    total: toMajorUnits(inv.total, inv.currency),
    currency: inv.currency,
  }));

  void logAuditEvent({
    tenantId: workspace.organizationId,
    userId: session.user.id,
    action: "INVOICE_EXPORT",
    entity: AuditEntity.INVOICE,
    details: {
      format: formatParam,
      statusFilter: query.status ?? "ALL",
      count: exportData.length,
    },
    ipAddress: getClientIp(request),
  });

  // Business date (Asia/Jakarta), the same calendar the exported cells use.
  const timestamp = formatDateForExport(new Date());

  if (formatParam === "csv") {
    const csvContent = exportToCSV(exportData);
    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="invoices-export-${timestamp}.csv"`,
      },
    });
  }

  // ?format=xlsx is the Excel export, but the body is SpreadsheetML 2003 XML,
  // not an OOXML zip, so it is labelled as what it is: .xml with the Excel
  // MIME type (an .xlsx name made Excel warn about a format mismatch).
  const spreadsheetXml = exportToXLSX(exportData);
  return new NextResponse(spreadsheetXml, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.ms-excel; charset=utf-8",
      "Content-Disposition": `attachment; filename="invoices-export-${timestamp}.xml"`,
    },
  });
};

export const GET = withTiming(
  withSpan("api.invoices.export", handleExport, {
    op: "http.server",
    attributes: { "api.operation": "export_invoices" },
  }),
  { metricName: "api_invoices_export_get_latency" },
);
