import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { PaymentInputSchema, recordPayment } from "@/lib/invoices/ledger";

/** Records money received outside the app, in full or in part. */
export const POST = workspaceRoute<{ id: string }>({ permission: "write", bucket: "invoices" }, async ({ request, actor, params }) => {
  const input = await readJson(request, PaymentInputSchema);
  const { payment, invoice } = await recordPayment(db, actor, params.id, { ...input, paidAt: new Date(input.paidAt) });
  return NextResponse.json({ data: { payment, invoice } }, { status: 201 });
});
