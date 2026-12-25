import type { NextRequest } from "next/server";

import { readiness } from "@/lib/monitoring/health";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** One probe per second from one address; each one runs a query. */
const MAX_REQUESTS_PER_MINUTE = 60;

export async function GET(request: NextRequest) {
  return (await rateLimit(request, "health-ready", { maxRequests: MAX_REQUESTS_PER_MINUTE })) ?? readiness();
}
