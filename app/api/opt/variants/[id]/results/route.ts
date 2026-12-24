import { NextResponse } from "next/server";

import { recordResults, resultsSchema } from "@/lib/ai/experiments";
import { numericId, platformAdminRoute } from "@/lib/api/platform-route";
import { readJson } from "@/lib/api/workspace-route";

export const POST = platformAdminRoute<{ id: string }>("platform-admin", async ({ request, params }) => {
  const results = await readJson(request, resultsSchema);
  return NextResponse.json({ data: await recordResults(numericId(params.id, "Variant"), results) }, { status: 201 });
});
