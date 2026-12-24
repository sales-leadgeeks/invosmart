import { NextResponse } from "next/server";
import { z } from "zod";

import { requestInvoiceDraft } from "@/lib/ai/invoice-draft";
import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { toCalendarDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { captureServerEvent } from "@/lib/server-telemetry";
import { getDocumentDefaults } from "@/lib/tax";
import { withSpan } from "@/lib/tracing";
import { withTiming } from "@/middleware/withTiming";

const RequestSchema = z.object({ prompt: z.string().trim().min(1).max(4_000) });

/** Proposes an invoice from a description. Nothing is saved. */
const postDraft = workspaceRoute({ permission: "write", bucket: "ai-drafts" }, async ({ request, actor }) => {
  const { prompt } = await readJson(request, RequestSchema);
  const { currency, timeZone } = await getDocumentDefaults(db, actor.organizationId);
  const draft = await requestInvoiceDraft({ kind: "prompt", text: prompt, today: toCalendarDate(new Date(), timeZone) }, currency);
  void captureServerEvent("ai_invoice_draft_generated", { userId: actor.userId, itemCount: draft.items.length });
  return NextResponse.json({ data: draft });
});

export const POST = withTiming(
  withSpan("api.invoices.ai", postDraft, { op: "http.server", attributes: { "api.operation": "ai_invoice_draft" } }),
  { metricName: "api_invoices_ai_latency" },
);
