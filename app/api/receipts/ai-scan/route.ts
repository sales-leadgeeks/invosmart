import { NextResponse } from "next/server";
import { z } from "zod";

import { requestReceiptDraft } from "@/lib/ai/invoice-draft";
import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { captureServerEvent } from "@/lib/server-telemetry";
import { getDocumentDefaults } from "@/lib/tax";
import { withSpan } from "@/lib/tracing";
import { withTiming } from "@/middleware/withTiming";

/** Base64 length of a 3 MB image; larger bodies are refused by the platform anyway. */
const MAX_IMAGE_LENGTH = 4_200_000;

// Only inline images: an http(s) URL would make the AI provider fetch it.
const RequestSchema = z.object({
  image: z
    .string()
    .max(MAX_IMAGE_LENGTH, "Image is too large")
    .regex(/^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/]+=*$/, "Image must be a PNG, JPEG or WebP data URL"),
});

/** Reads a receipt photo for an expense or an invoice draft. Neither the photo nor the result is saved. */
const postScan = workspaceRoute({ permission: "write", bucket: "ai-drafts" }, async ({ request, actor }) => {
  const { image } = await readJson(request, RequestSchema);
  const { currency } = await getDocumentDefaults(db, actor.organizationId);
  const draft = await requestReceiptDraft(image, currency);
  void captureServerEvent("ai_receipt_scanned", { userId: actor.userId, itemCount: draft.items.length });
  return NextResponse.json({ data: draft });
});

export const POST = withTiming(
  withSpan("api.receipts.ai-scan", postScan, { op: "http.server", attributes: { "api.operation": "ai_receipt_scan" } }),
  { metricName: "api_receipts_ai_scan_latency" },
);
