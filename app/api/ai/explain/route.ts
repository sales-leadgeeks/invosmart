import { NextResponse } from "next/server";
import { z } from "zod";

import { explainRecommendation } from "@/lib/ai/explain";
import { platformAdminRoute } from "@/lib/api/platform-route";
import { readJson } from "@/lib/api/workspace-route";
import { getRequestI18n } from "@/lib/i18n/request";
import { withTiming } from "@/middleware/withTiming";

const bodySchema = z.object({ recommendationId: z.string().min(1).max(100) }).strict();

const explain = platformAdminRoute("ai-explain", async ({ request, userId }) => {
  const { recommendationId } = await readJson(request, bodySchema);
  const { why, context, dataBasis, confidence } = await explainRecommendation(recommendationId, userId, getRequestI18n(request).locale);
  return NextResponse.json({ data: { recommendationId, why, context, dataBasis, confidence } }, { status: 201 });
});

export const POST = withTiming(explain);
