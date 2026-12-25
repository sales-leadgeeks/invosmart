import { NextRequest, NextResponse } from "next/server";

import { requireCronAuthorization } from "@/lib/cron-auth";
import { db } from "@/lib/db";
import { runRecurringInvoices } from "@/lib/recurring/run";

export const maxDuration = 60;

/** Creates the invoices that are due and emails those of auto-send schedules. */
export async function GET(request: NextRequest) {
  const authError = requireCronAuthorization(request);
  if (authError) return authError;
  return NextResponse.json({ success: true, ...(await runRecurringInvoices(db)) });
}
