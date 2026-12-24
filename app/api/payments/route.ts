import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { listPayments, parsePaymentListQuery } from "@/lib/receipts/list";

/** Money received, newest first; the parameters are those of /app/receipts. `limit` is the older name of `pageSize`. */
export const GET = workspaceRoute({ permission: "read", bucket: "payments" }, async ({ request, scope }) => {
  const { limit, ...params } = Object.fromEntries(request.nextUrl.searchParams);
  const { payments, pagination } = await listPayments(db, scope, parsePaymentListQuery({ pageSize: limit, ...params }));
  return NextResponse.json({
    items: payments.map((payment) => ({
      id: payment.id,
      invoiceId: payment.invoice.id,
      invoiceNo: payment.invoice.number,
      customerName: payment.invoice.client,
      amount: payment.paidAmount,
      refundedAmount: payment.refundedAmount,
      currency: payment.paidCurrency,
      paidAt: payment.paidAt,
      method: payment.method,
    })),
    pagination,
  });
});
