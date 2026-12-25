import { NextResponse } from "next/server";

import { platformAdminRoute } from "@/lib/api/platform-route";
import { runUptimeChecks } from "@/lib/monitoring/uptime";

export const maxDuration = 60;

/** Checks the monitored addresses now. They come from the configuration, never from the request. */
export const POST = platformAdminRoute("platform-admin", async () => {
  const results = await runUptimeChecks();
  return NextResponse.json({ data: { checked: results.length, down: results.filter(({ status }) => status === "DOWN").length } });
});
