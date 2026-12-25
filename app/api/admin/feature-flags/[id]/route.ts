import { NextResponse } from "next/server";

import { platformAdminRoute } from "@/lib/api/platform-route";
import { readJson } from "@/lib/api/workspace-route";
import { deleteFlag, updateFlag, updateFlagSchema } from "@/lib/feature-flags";

export const PATCH = platformAdminRoute<{ id: string }>("platform-admin", async ({ request, params, userId }) => {
  const input = await readJson(request, updateFlagSchema);
  return NextResponse.json({ data: await updateFlag(params.id, input, userId) });
});

export const DELETE = platformAdminRoute<{ id: string }>("platform-admin", async ({ params, userId }) => {
  await deleteFlag(params.id, userId);
  return new Response(null, { status: 204 });
});
