import { NextResponse } from "next/server";
import { z } from "zod";

import { chooseWinner } from "@/lib/ai/experiments";
import { numericId, platformAdminRoute } from "@/lib/api/platform-route";
import { readJson } from "@/lib/api/workspace-route";

const bodySchema = z.object({ variantId: z.number().int().positive() }).strict();

export const POST = platformAdminRoute<{ id: string }>("platform-admin", async ({ request, params, userId }) => {
  const { variantId } = await readJson(request, bodySchema);
  return NextResponse.json({ data: await chooseWinner(numericId(params.id, "Experiment"), variantId, userId) });
});
