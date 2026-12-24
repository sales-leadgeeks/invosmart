import { NextResponse } from "next/server";
import { z } from "zod";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { ConfirmSchema } from "@/lib/schemas";
import { transferOwnership } from "@/lib/workspace-closing";

const TransferSchema = z.object({ membershipId: z.string().min(1).max(64), confirm: ConfirmSchema }).strict();

/** Makes another member the owner. */
export const PUT = workspaceRoute<{ id: string }>({ permission: "own_workspace", bucket: "account-password", workspaceParam: "id" }, async ({ request, params, actor }) => {
  const { membershipId, confirm } = await readJson(request, TransferSchema);
  await transferOwnership(db, { ...actor, organizationId: params.id }, membershipId, confirm);
  return NextResponse.json({ ok: true });
});
