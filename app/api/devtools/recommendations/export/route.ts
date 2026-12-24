import { exportRecommendations } from "@/lib/ai/optimizer";
import { parseRecommendationFilter } from "@/lib/ai/recommendation-filter";
import { platformAdminRoute } from "@/lib/api/platform-route";
import { getRequestI18n } from "@/lib/i18n/request";
import { parseSpreadsheetFormat, spreadsheetResponse } from "@/lib/spreadsheet/response";
import type { Row } from "@/lib/spreadsheet/table";

export const GET = platformAdminRoute("export", async ({ request }) => {
  const params = request.nextUrl.searchParams;
  const { t } = getRequestI18n(request);
  const rows = await exportRecommendations(parseRecommendationFilter(Object.fromEntries(params)));
  return spreadsheetResponse(parseSpreadsheetFormat(params.get("format")), "ai-recommendations", [
    {
      name: t("operator.recommendations.title"),
      columns: [
        { header: "ID", width: 28 },
        { header: t("operator.recommendations.route"), width: 28 },
        { header: t("operator.recommendations.suggestion"), width: 60 },
        { header: t("operator.recommendations.expected"), width: 40 },
        { header: t("operator.recommendations.confidence") },
        { header: t("common.status") },
        { header: t("operator.recommendations.policy") },
        { header: t("operator.recommendations.policyReasons"), width: 24 },
        { header: t("operator.recommendations.measured") },
        { header: t("operator.recommendations.withdrawn") },
        { header: t("operator.recommendations.why"), width: 60 },
        { header: t("operator.recommendations.context"), width: 40 },
        { header: t("operator.recommendations.basis"), width: 40 },
        { header: t("operator.recommendations.created"), width: 22 },
        { header: t("operator.recommendations.doneAt"), width: 22 },
      ],
      rows: rows.map((row): Row => {
        const explanation = row.explanations[0];
        return [
          row.id,
          row.route,
          row.change,
          row.impact,
          row.confidence,
          row.status,
          row.policyStatus,
          row.policyReason,
          row.evaluatedAt ? row.deltaImpact : null,
          row.rollback ? t("common.yes") : t("common.no"),
          explanation?.why ?? null,
          explanation?.context ?? null,
          Array.isArray(explanation?.dataBasis) ? explanation.dataBasis.join("; ") : null,
          row.createdAt.toISOString(),
          row.appliedAt?.toISOString() ?? null,
        ];
      }),
    },
  ]);
});
