import { NextResponse } from "next/server";
import { z } from "zod";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { deleteInvoice, updateInvoice } from "@/lib/invoices/service";

const BulkSchema = z
  .object({
    action: z.enum(["markSent", "markPaid", "delete"]),
    ids: z.array(z.string().min(1)).min(1).max(100),
  })
  .strict();

/**
 * Applies one action to several invoices. Each invoice succeeds or fails on its
 * own, under the same rules as the single-invoice endpoints.
 */
export const POST = workspaceRoute({ permission: "write", bucket: "invoices" }, async ({ request, actor }) => {
  const { action, ids } = await readJson(request, BulkSchema);
  const results: Array<{ id: string; ok: boolean; code?: string }> = [];
  for (const id of new Set(ids)) {
    try {
      if (action === "delete") await deleteInvoice(db, actor, id);
      else await updateInvoice(db, actor, id, { status: action === "markPaid" ? "PAID" : "SENT" });
      results.push({ id, ok: true });
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      results.push({ id, ok: false, code: error.code });
    }
  }
  return NextResponse.json({ data: { results, succeeded: results.filter(({ ok }) => ok).length } });
});
