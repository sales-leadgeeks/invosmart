import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { VoidInputSchema, voidInvoice } from "@/lib/invoices/ledger";

export const POST = workspaceRoute<{ id: string }>({ permission: "write", bucket: "invoices" }, async ({ request, actor, params }) => {
  const { reason } = await readJson(request, VoidInputSchema);
  return NextResponse.json({ data: await voidInvoice(db, actor, params.id, reason) });
});
