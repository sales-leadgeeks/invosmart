import { NextResponse, type NextRequest } from "next/server";

import { requireCronAuthorization } from "@/lib/cron-auth";
import { db } from "@/lib/db";
import { dispatchWebhooks } from "@/lib/webhooks/dispatch";

export const dynamic = "force-dynamic";
/** Room for slow receivers: every request has its own 15-second limit. */
export const maxDuration = 300;

/** The next run starts a minute later and continues. */
const BUDGET_MS = 45_000;

/** Sends due webhook deliveries (lib/webhooks/dispatch.ts). Runs every minute. */
export async function GET(request: NextRequest) {
  const authError = requireCronAuthorization(request);
  if (authError) return authError;
  return NextResponse.json({ success: true, ...(await dispatchWebhooks(db, { budgetMs: BUDGET_MS })) });
}
