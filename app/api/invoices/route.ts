import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { markUserOverdueInvoices } from "@/lib/invoices";
import { sumInvoicesByCurrency } from "@/lib/invoices/revenue";
import { createInvoice } from "@/lib/invoices/service";
import { InvoiceCreateSchema, InvoiceStatusEnum, invoiceStatusValues, type InvoiceStatusValue } from "@/lib/schemas";
import { withSpan } from "@/lib/tracing";
import { withTiming } from "@/middleware/withTiming";

const parseStatusFilter = (value: string | null): InvoiceStatusValue | undefined => {
  if (!value || value.toUpperCase() === "ALL") return undefined;
  const parsed = InvoiceStatusEnum.safeParse(value.toUpperCase());
  if (!parsed.success) throw new DomainError("INVALID_STATUS_FILTER", "Invalid status filter");
  return parsed.data;
};

const getInvoices = workspaceRoute({ permission: "read", bucket: "invoices" }, async ({ request, scope, actor }) => {
  const status = parseStatusFilter(request.nextUrl.searchParams.get("status"));
  await markUserOverdueInvoices(db, actor.userId, new Date(), actor.organizationId);

  const [invoices, revenue, statusGroups] = await Promise.all([
    db.invoice.findMany({
      where: { ...scope, ...(status ? { status } : {}) },
      take: 20,
      orderBy: { createdAt: "desc" },
    }),
    sumInvoicesByCurrency(db, { ...scope, status: "PAID" }),
    db.invoice.groupBy({ by: ["status"], where: scope, _count: { _all: true } }),
  ]);
  const counts = Object.fromEntries(invoiceStatusValues.map((value) => [value, 0])) as Record<InvoiceStatusValue, number>;
  for (const group of statusGroups) counts[group.status] = group._count._all;

  return NextResponse.json({
    data: invoices,
    stats: { revenue, unpaid: counts.UNPAID, overdue: counts.OVERDUE },
    filterCounts: { ALL: Object.values(counts).reduce((sum, count) => sum + count, 0), ...counts },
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
