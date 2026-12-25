import { NextResponse } from "next/server";
import { z } from "zod";

import { decideRecommendation } from "@/lib/ai/optimizer";
import { platformAdminRoute } from "@/lib/api/platform-route";
import { readJson } from "@/lib/api/workspace-route";

const bodySchema = z.object({ status: z.enum(["APPLIED", "REJECTED"]) }).strict();

export const PATCH = platformAdminRoute<{ id: string }>("platform-admin", async ({ request, params, userId }) => {
  const body = await readJson(request, bodySchema);
  const { id, status } = await decideRecommendation(params.id, body.status, userId);
  return NextResponse.json({ data: { id, status } });
});
