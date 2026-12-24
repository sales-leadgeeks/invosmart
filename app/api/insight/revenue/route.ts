import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { getInvoiceCurrencies, pickCurrency } from "@/lib/invoices/currencies";
import { loadInsight, toRevenueInsight } from "@/lib/reports/insight";
import { getDocumentDefaults } from "@/lib/tax";
import { withSpan } from "@/lib/tracing";
import { requireOrganization } from "@/lib/workspace-settings";

/** Money received per month over the last six months, in one currency. */
const getRevenue = workspaceRoute({ permission: "read", bucket: "insight" }, async ({ request, actor }) => {
  const organizationId = requireOrganization(actor);
  const currencies = await getInvoiceCurrencies(db, { organizationId });
  const currency = pickCurrency(currencies, request.nextUrl.searchParams.get("currency"));
  const { timeZone } = await getDocumentDefaults(db, organizationId);
  return NextResponse.json(toRevenueInsight(await loadInsight(db, { organizationId, currency, timeZone }), currency, currencies));
});

export const GET = withSpan("api.insight.revenue", getRevenue, {
  op: "http.server",
  attributes: { "api.operation": "revenue_insight" },
});
