import type { NextRequest } from "next/server";

import { liveness, readiness } from "@/lib/monitoring/health";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Same as /live; `?db=1` is the readiness check that the uptime cron probes. */
export async function GET(request: NextRequest) {
  if (new URL(request.url).searchParams.get("db") !== "1") return liveness();
  return (await rateLimit(request, "health-db")) ?? readiness();
}
