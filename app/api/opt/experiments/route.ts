import { NextResponse } from "next/server";

import { startExperiment, startExperimentSchema } from "@/lib/ai/experiments";
import { platformAdminRoute } from "@/lib/api/platform-route";
import { readJson } from "@/lib/api/workspace-route";

export const POST = platformAdminRoute("platform-admin", async ({ request, userId }) => {
  const input = await readJson(request, startExperimentSchema);
  return NextResponse.json({ data: await startExperiment(input, userId) }, { status: 201 });
});
