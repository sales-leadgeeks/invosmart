import { NextResponse } from "next/server";
import { z } from "zod";

import { readOptionalJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { sendInvoice } from "@/lib/invoices/send";

const SendSchema = z.object({
  /** Omitted: the client's address. */
  to: z.string().max(320).optional(),
});

export const POST = workspaceRoute<{ id: string }>({ permission: "write", bucket: "invoice-send-email" }, async ({ request, actor, params }) => {
  const { to } = await readOptionalJson(request, SendSchema);
  const result = await sendInvoice(db, actor, params.id, to);
  if (result.ok) return NextResponse.json({ success: true, messageId: result.messageId, attempt: result.attempt, status: "accepted" });

  const { attempt, retryable, retryAt } = result;
  const seconds = retryAt ? Math.max(1, Math.ceil((new Date(retryAt).getTime() - Date.now()) / 1000)) : null;
  return NextResponse.json(
    { error: "Failed to send email", code: retryable ? "EMAIL_UNAVAILABLE" : "EMAIL_REJECTED", attempt, retryable, ...(retryAt ? { retryAt } : {}) },
    { status: retryable ? 503 : 502, ...(seconds ? { headers: { "Retry-After": String(seconds) } } : {}) },
  );
});
