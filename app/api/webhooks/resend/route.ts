import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { handleResendEvent, type ResendEvent } from "@/lib/email/events";
import { verifyResendWebhook } from "@/lib/email/resend";

export const runtime = "nodejs";

/** Delivery events from Resend. The signature covers the raw body and is checked first. */
export async function POST(request: Request) {
  const payload = await request.text();
  const header = (name: string) => request.headers.get(`svix-${name}`) || request.headers.get(`webhook-${name}`) || undefined;
  const id = header("id");
  let event: ResendEvent;
  try {
    event = verifyResendWebhook(payload, { id, timestamp: header("timestamp"), signature: header("signature") }) as unknown as ResendEvent;
  } catch (error) {
    console.warn("[ResendWebhook] signature verification failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 });
  }
  try {
    // Valid events that are not about anything here are acknowledged, so they are not sent again.
    return NextResponse.json({ received: true, ...(await handleResendEvent(db, event, id)) });
  } catch (error) {
    console.error("[ResendWebhook] failed to persist delivery event", error);
    // A 5xx tells Resend to retry a valid event when our database is down.
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
