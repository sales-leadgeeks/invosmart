import { NextResponse } from "next/server";
import { z } from "zod";

import { runScheduledTick, setLoopPaused } from "@/lib/ai/loop";
import { platformAdminRoute } from "@/lib/api/platform-route";
import { readJson } from "@/lib/api/workspace-route";
import { DomainError } from "@/lib/errors";

export const maxDuration = 60;

const bodySchema = z.object({ action: z.enum(["pause", "resume", "run"]) }).strict();

/** Switches the loop for every instance, or runs it once now under the same lease as the cron. */
export const POST = platformAdminRoute("platform-admin", async ({ request, userId }) => {
  const { action } = await readJson(request, bodySchema);
  if (action !== "run") return NextResponse.json({ data: await setLoopPaused(action === "pause", userId) });
  const result = await runScheduledTick({ now: new Date(), force: true });
  if ("skipped" in result) throw new DomainError(`LOOP_${result.skipped.toUpperCase()}`, "The loop did not run", 409);
  return NextResponse.json({ data: result });
});
