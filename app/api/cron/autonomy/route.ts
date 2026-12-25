import { NextResponse, type NextRequest } from "next/server";

import { runScheduledTick } from "@/lib/ai/loop";
import { requireCronAuthorization } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";

/**
 * One run of the autonomy loop (vercel.json, every 5 minutes; lib/ai/loop.ts).
 * It answers `skipped` while the loop is switched off, paused or already
 * running. `?force=1` runs it before it is due.
 */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const handle = async (request: NextRequest) => {
  const denied = requireCronAuthorization(request);
  if (denied) return denied;
  try {
    const result = await runScheduledTick({ now: new Date(), force: request.nextUrl.searchParams.get("force") === "1" });
    logger.info("Autonomy run finished", { result });
    return NextResponse.json(result);
  } catch (error) {
    logger.error("Autonomy run failed", { error });
    return NextResponse.json({ error: "Autonomy run failed" }, { status: 500 });
  }
};

export const GET = handle;
export const POST = handle;
