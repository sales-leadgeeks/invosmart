import { NextResponse } from "next/server";
import { z } from "zod";

import { requestInsight } from "@/lib/ai/insight";
import { readOptionalJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { getRequestI18n } from "@/lib/i18n/request";
import { pickCurrency } from "@/lib/invoices/currencies";
import { loadInsight } from "@/lib/reports/insight";
import { getReportCurrencies } from "@/lib/reports/request";
import { captureServerEvent } from "@/lib/server-telemetry";
import { getDocumentDefaults } from "@/lib/tax";
import { requireOrganization } from "@/lib/workspace-settings";
import { withTiming } from "@/middleware/withTiming";

const RequestSchema = z.object({ currency: z.string().max(3).optional() }).strict();

/** AI text about the workspace's own numbers, which the server reads itself. */
const postInsight = workspaceRoute({ permission: "read", bucket: "ai-invoice-insight" }, async ({ request, actor }) => {
  const organizationId = requireOrganization(actor);
  const input = await readOptionalJson(request, RequestSchema);
  const { timeZone, currency: defaultCurrency } = await getDocumentDefaults(db, organizationId);
  const currency = pickCurrency(await getReportCurrencies(db, organizationId, defaultCurrency), input.currency);
  const insight = await loadInsight(db, { organizationId, currency, timeZone });
  const data = await requestInsight(insight, currency, getRequestI18n(request).locale);
  void captureServerEvent("ai_invoice_insight_generated", { userId: actor.userId });
  return NextResponse.json({ data });
});

export const POST = withTiming(postInsight);
