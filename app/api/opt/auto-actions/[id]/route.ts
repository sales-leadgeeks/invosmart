import { NextResponse } from "next/server";
import { z } from "zod";

import { setAutoActionStatus } from "@/lib/ai/auto-actions";
import { numericId, platformAdminRoute } from "@/lib/api/platform-route";
import { readJson } from "@/lib/api/workspace-route";

const bodySchema = z.object({ status: z.enum(["applied", "reverted"]), reason: z.string().trim().max(500).optional() }).strict();

/** Reverts an automated action or applies it again. */
export const PATCH = platformAdminRoute<{ id: string }>("platform-admin", async ({ request, params, userId }) => {
  const { status, reason } = await readJson(request, bodySchema);
  const action = await setAutoActionStatus(numericId(params.id, "Automated action"), { status, reason: reason || undefined, userId });
  return NextResponse.json({ data: { id: action.id, status: action.status } });
});
