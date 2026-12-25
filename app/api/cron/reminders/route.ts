import { NextResponse, type NextRequest } from "next/server";

import { requireCronAuthorization } from "@/lib/cron-auth";
import { db } from "@/lib/db";
import { markOverdueInvoices } from "@/lib/invoices";
import { scheduleReminders } from "@/lib/reminders/schedule";

export const maxDuration = 60;

/**
 * Marks invoices that passed their due date and creates the reminders that are
 * due. Both are safe to repeat; /api/cron/reminder-delivery sends them.
 */
export async function GET(request: NextRequest) {
  const authError = requireCronAuthorization(request);
  if (authError) return authError;
  const now = new Date();
  const overdue = await markOverdueInvoices(db, {}, now);
  const summary = await scheduleReminders(db, now);
  return NextResponse.json({ success: true, timestamp: now.toISOString(), overdue, ...summary });
}
