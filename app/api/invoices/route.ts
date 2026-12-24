import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { markUserOverdueInvoices } from "@/lib/invoices";
import { listInvoices, parseInvoiceListQuery } from "@/lib/invoices/list";
import { receivedByCurrency } from "@/lib/invoices/revenue";
import { createInvoice } from "@/lib/invoices/service";
import { InvoiceCreateSchema, InvoiceStatusEnum } from "@/lib/schemas";
import { getDocumentDefaults } from "@/lib/tax";
import { withSpan } from "@/lib/tracing";
import { withTiming } from "@/middleware/withTiming";

/** Unlike the page, the API reports an unknown status instead of ignoring it. */
const assertStatusFilter = (value: string | null) => {
  if (!value || value.toUpperCase() === "ALL" || InvoiceStatusEnum.safeParse(value.toUpperCase()).success) return;
  throw new DomainError("INVALID_STATUS_FILTER", "Invalid status filter");
};

/** One page of invoices; the parameters are those of /app/invoices (lib/invoices/list.ts). */
const getInvoices = workspaceRoute({ permission: "read", bucket: "invoices" }, async ({ request, scope, actor }) => {
  const params = request.nextUrl.searchParams;
  assertStatusFilter(params.get("status"));
  const query = parseInvoiceListQuery(Object.fromEntries(params));
  await markUserOverdueInvoices(db, actor.userId, new Date(), actor.organizationId);

  const { timeZone } = await getDocumentDefaults(db, actor.organizationId);
  const [{ invoices, counts, pagination }, revenue] = await Promise.all([
    listInvoices(db, scope, query, timeZone),
    receivedByCurrency(db, scope),
  ]);
  return NextResponse.json({
    data: invoices,
    pagination,
    stats: { revenue, unpaid: counts.UNPAID, overdue: counts.OVERDUE },
    filterCounts: counts,
  });
});

const postInvoice = workspaceRoute({ permission: "write", bucket: "invoices" }, async ({ request, actor }) => {
  const { status, issuedAt, ...content } = await readJson(request, InvoiceCreateSchema);
  if (status !== "DRAFT" && status !== "SENT") {
    throw new DomainError("INVALID_INITIAL_STATUS", "Invalid initial invoice status");
  }
  const invoice = await createInvoice(db, actor, {
    ...content,
    status,
    ...(issuedAt ? { issuedAt: new Date(issuedAt) } : {}),
  });
  return NextResponse.json({ data: invoice }, { status: 201 });
});

export const GET = withTiming(
  withSpan("api.invoices.list", getInvoices, {
    op: "http.server",
    attributes: { "api.operation": "list_invoices" },
  }),
  { metricName: "api_invoices_get_latency" },
);
export const POST = withTiming(
  withSpan("api.invoices.create", postInvoice, {
    op: "http.server",
    attributes: { "api.operation": "create_invoice" },
  }),
  { metricName: "api_invoices_post_latency" },
);
