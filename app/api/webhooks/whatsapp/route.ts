import { NextResponse, type NextRequest } from "next/server";

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { handleWhatsAppStatuses, isWhatsAppSignatureValid, verifySubscription } from "@/lib/whatsapp/webhook";

export const runtime = "nodejs";

export function GET(request: NextRequest) {
  const challenge = verifySubscription(request.nextUrl.searchParams);
  return challenge === null ? NextResponse.json({ error: "Forbidden" }, { status: 403 }) : new NextResponse(challenge, { headers: { "content-type": "text/plain" } });
}

/** Delivery statuses from Meta. The signature covers the raw body and is checked first. */
export async function POST(request: NextRequest) {
  const body = await request.text();
  if (!isWhatsAppSignatureValid(body, request.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  try {
    return NextResponse.json({ received: true, matched: await handleWhatsAppStatuses(db, payload as Parameters<typeof handleWhatsAppStatuses>[1]) });
  } catch (error) {
    logger.error("WhatsApp statuses could not be saved", { error });
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
