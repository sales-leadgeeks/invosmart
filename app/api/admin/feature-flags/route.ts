import { NextResponse } from "next/server";

import { platformAdminRoute } from "@/lib/api/platform-route";
import { readJson } from "@/lib/api/workspace-route";
import { createFlag, createFlagSchema, listFlags } from "@/lib/feature-flags";

export const GET = platformAdminRoute("platform-admin", async () => NextResponse.json({ data: await listFlags() }));

export const POST = platformAdminRoute("platform-admin", async ({ request, userId }) => {
  const input = await readJson(request, createFlagSchema);
  return NextResponse.json({ data: await createFlag(input, userId) }, { status: 201 });
});
