import { NextResponse } from "next/server";

import { collectRecommendations } from "@/lib/ai/optimizer";
import { platformAdminRoute } from "@/lib/api/platform-route";

export const maxDuration = 60;

/** Asks the model about the routes that are slow right now. */
export const POST = platformAdminRoute("ai-optimizer", async ({ userId }) => {
  const created = await collectRecommendations(userId);
  return NextResponse.json({ data: { created: created.length } }, { status: 201 });
});
