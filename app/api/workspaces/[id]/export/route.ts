import { workspaceRoute } from "@/lib/api/workspace-route";
import { logAuditEvent } from "@/lib/audit/auditLogger";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { getRequestI18n } from "@/lib/i18n/request";
import { spreadsheetResponse } from "@/lib/spreadsheet/response";
import { getDocumentDefaults } from "@/lib/tax";
import { workspaceSheets } from "@/lib/workspace-export";

export const maxDuration = 60;

/** Every business record of the workspace as one .xlsx file. */
export const GET = workspaceRoute<{ id: string }>({ permission: "manage_workspace", bucket: "export", workspaceParam: "id" }, async ({ request, params, actor }) => {
  const { timeZone } = await getDocumentDefaults(db, params.id);
  const { t } = getRequestI18n(request, timeZone);
  const response = await db.$transaction(
    (tx) => spreadsheetResponse("xlsx", `workspace-export-${toCalendarDate(new Date(), timeZone)}`, workspaceSheets(tx, { organizationId: params.id, timeZone, t })),
    { isolationLevel: "RepeatableRead", timeout: maxDuration * 1_000 },
  );
  void logAuditEvent({ tenantId: params.id, userId: actor.userId, action: "WORKSPACE_EXPORT", entity: "Organization", entityId: params.id, ipAddress: actor.ipAddress });
  return response;
});
