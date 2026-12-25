import { NextResponse, type NextRequest } from "next/server";

import { requireCronAuthorization } from "@/lib/cron-auth";
import { runUptimeChecks } from "@/lib/monitoring/uptime";

export const maxDuration = 60;

/** Checks the monitored addresses. They come from the configuration, never from the request. */
export async function GET(request: NextRequest) {
  const authError = requireCronAuthorization(request);
  if (authError) return authError;
  const results = await runUptimeChecks();
  const down = results.filter(({ status }) => status === "DOWN").length;
  return NextResponse.json({ success: true, timestamp: new Date().toISOString(), checked: results.length, down });
}
