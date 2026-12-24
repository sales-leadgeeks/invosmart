import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { areReceiptsEnabled } from "@/lib/receipts/guards";

export const GET = workspaceRoute<{ id: string }>({ permission: "read", bucket: "receipts" }, async ({ params, scope }) => {
  if (!areReceiptsEnabled()) throw new DomainError("RECEIPTS_DISABLED", "Receipts are turned off", 403);
  const receipt = await db.receipt.findFirst({ where: { id: params.id, payment: { invoice: scope } }, select: { id: true } });
  if (!receipt) throw notFoundError("Receipt");
  const data = await db.receiptAuditLog.findMany({ where: { receiptId: receipt.id }, orderBy: { createdAt: "desc" }, take: 50 });
  return NextResponse.json({ data });
});
