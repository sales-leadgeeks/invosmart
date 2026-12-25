import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { removePayment } from "@/lib/invoices/ledger";

/** Undoes a manual payment that was recorded by mistake. */
export const DELETE = workspaceRoute<{ id: string; paymentId: string }>(
  { permission: "write", bucket: "invoices" },
  async ({ actor, params }) => NextResponse.json({ data: await removePayment(db, actor, params.id, params.paymentId) }),
);
