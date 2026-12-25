import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { isAgentEnabled } from "@/lib/ai/flags";
import { writeInsight } from "@/lib/ai/insightAgent";
import { runLearningCycle } from "@/lib/ai/learning";
import { platformAdminRoute } from "@/lib/api/platform-route";
import { DomainError } from "@/lib/errors";
import { getRequestI18n } from "@/lib/i18n/request";
import { isPerformanceDataConfigured } from "@/lib/monitoring/posthog-query";

export const maxDuration = 60;

/** Measures the finished changes now instead of at the next run of the loop. */
export const POST = platformAdminRoute("ai-optimizer", async ({ request }) => {
  if (!isAgentEnabled("learning")) throw new DomainError("AGENT_DISABLED", "The learning agent is switched off", 503);
  if (!isPerformanceDataConfigured()) throw new DomainError("PERFORMANCE_NOT_CONFIGURED", "PostHog queries are not configured", 503);
  const { evaluations, withdrawn } = await runLearningCycle();
  const insight = await writeInsight(randomUUID(), evaluations, getRequestI18n(request).locale);
  return NextResponse.json({ data: { evaluated: evaluations.length, withdrawn, insight } });
});
