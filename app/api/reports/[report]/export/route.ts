import { logAuditEvent } from "@/lib/audit/auditLogger";
import { workspaceRoute } from "@/lib/api/workspace-route";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { getRequestI18n } from "@/lib/i18n/request";
import { getReportCurrencies, hasPeriod, parseReportName, parseReportRequest } from "@/lib/reports/request";
import { reportSheets } from "@/lib/reports/sheets";
import { parseSpreadsheetFormat, spreadsheetResponse } from "@/lib/spreadsheet/response";
import { getDocumentDefaults } from "@/lib/tax";
import { requireOrganization } from "@/lib/workspace-settings";

export const maxDuration = 60;

/** A report as .xlsx (the default) or .csv; the parameters are those of /app/reports. */
export const GET = workspaceRoute<{ report: string }>({ permission: "read", bucket: "export" }, async ({ request, params, actor }) => {
  const report = parseReportName(params.report);
  if (!report) throw notFoundError("Report");
  const organizationId = requireOrganization(actor);
  const query = Object.fromEntries(request.nextUrl.searchParams);
  const format = parseSpreadsheetFormat(query.format ?? null);
  const { timeZone, currency: defaultCurrency } = await getDocumentDefaults(db, organizationId);
  const today = toCalendarDate(new Date(), timeZone);
  const reportRequest = parseReportRequest(report, query, { today, currencies: await getReportCurrencies(db, organizationId, defaultCurrency) });
  const { currency, period } = reportRequest;
  const { t } = getRequestI18n(request, timeZone);

  const sheets = await reportSheets({ db, scope: { organizationId, currency, timeZone }, today, request: reportRequest, t });
  const dates = hasPeriod(report) ? `${period.from}-${period.to}` : today;
  void logAuditEvent({
    tenantId: organizationId,
    userId: actor.userId,
    action: "REPORT_EXPORT",
    entity: "Report",
    entityId: report,
    details: { format, currency, ...(hasPeriod(report) ? { from: period.from, to: period.to } : {}) },
    ipAddress: actor.ipAddress,
  });
  return spreadsheetResponse(format, `${report}-${currency}-${dates}`, sheets);
});
