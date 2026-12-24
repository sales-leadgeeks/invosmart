import { logAuditEvent } from "@/lib/audit/auditLogger";
import { workspaceRoute } from "@/lib/api/workspace-route";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { expenseSheet } from "@/lib/expenses/export";
import { expenseListWhere, parseExpenseListQuery } from "@/lib/expenses/list";
import { getRequestI18n } from "@/lib/i18n/request";
import { parseSpreadsheetFormat, spreadsheetResponse } from "@/lib/spreadsheet/response";
import { getDocumentDefaults } from "@/lib/tax";
import { requireOrganization } from "@/lib/workspace-settings";

export const maxDuration = 60;

/** The expense list as .xlsx (the default) or .csv, with the filters and order of the page. */
export const GET = workspaceRoute({ permission: "read", bucket: "export" }, async ({ request, actor }) => {
  const organizationId = requireOrganization(actor);
  const params = request.nextUrl.searchParams;
  const format = parseSpreadsheetFormat(params.get("format"));
  const query = parseExpenseListQuery(Object.fromEntries(params));
  const { timeZone } = await getDocumentDefaults(db, organizationId);
  const { t } = getRequestI18n(request, timeZone);
  const { count, response } = await db.$transaction(
    async (tx) => ({
      count: await tx.expense.count({ where: expenseListWhere(organizationId, query) }),
      response: await spreadsheetResponse(format, `expenses-${toCalendarDate(new Date(), timeZone)}`, [expenseSheet(tx, organizationId, query, t)]),
    }),
    { isolationLevel: "RepeatableRead", timeout: maxDuration * 1_000 },
  );
  void logAuditEvent({
    tenantId: organizationId,
    userId: actor.userId,
    action: "EXPENSE_EXPORT",
    entity: "Expense",
    details: { format, count },
    ipAddress: actor.ipAddress,
  });
  return response;
});
