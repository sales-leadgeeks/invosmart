import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { duplicateInvoice } from "@/lib/invoices/service";

export const POST = workspaceRoute<{ id: string }>({ permission: "write", bucket: "invoices" }, async ({ actor, params }) =>
  NextResponse.json({ data: await duplicateInvoice(db, actor, params.id) }, { status: 201 }),
);
