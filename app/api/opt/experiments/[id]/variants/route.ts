import { NextResponse } from "next/server";
import { z } from "zod";

import { addVariant } from "@/lib/ai/experiments";
import { numericId, platformAdminRoute } from "@/lib/api/platform-route";
import { readJson } from "@/lib/api/workspace-route";

/** Without `content` the model writes the variant. */
const bodySchema = z.object({ content: z.record(z.string(), z.unknown()).optional() }).strict();

export const POST = platformAdminRoute<{ id: string }>("ai-variants", async ({ request, params }) => {
  const { content } = await readJson(request, bodySchema);
  return NextResponse.json({ data: await addVariant(numericId(params.id, "Experiment"), content) }, { status: 201 });
});
