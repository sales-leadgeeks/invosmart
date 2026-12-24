import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { createCreditNote, CreditNoteInputSchema } from "@/lib/invoices/ledger";

export const POST = workspaceRoute<{ id: string }>({ permission: "write", bucket: "invoices" }, async ({ request, actor, params }) => {
  const input = await readJson(request, CreditNoteInputSchema);
  return NextResponse.json({ data: await createCreditNote(db, actor, params.id, input) }, { status: 201 });
});
