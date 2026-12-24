import { z } from "zod";

import type { Locale } from "@/lib/i18n/core";
import { logger } from "@/lib/logger";

import { askModel, extractJsonObject, isAiConfigured } from "./invoice-draft";
import type { Evaluation } from "./learning";
import { dispatchEvent } from "./orchestrator";

const answerSchema = z.object({ insight: z.string().trim().min(1).max(1_500) });

const LANGUAGES: Record<Locale, string> = { en: "English", id: "Indonesian" };

/** A short reading of measured results for the operator who asked for them. Null without an AI key. */
export const writeInsight = async (traceId: string, evaluations: Evaluation[], locale: Locale): Promise<string | null> => {
  if (evaluations.length === 0 || !isAiConfigured()) return null;
  try {
    const { insight } = await askModel(
      "insight-report",
      {
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content: `You summarise measured page speed changes for an operator in plain ${LANGUAGES[locale]}, in at most three sentences. "impact" 0.1 means 10% faster, -0.1 means 10% slower. Use only the numbers you are given.
Answer with one JSON object and nothing else: { "insight": string }`,
          },
          { role: "user", content: JSON.stringify(evaluations.map(({ route, impact }) => ({ route, impact }))) },
        ],
      },
      (content) => answerSchema.parse(extractJsonObject(content)),
    );
    await dispatchEvent({ type: "insight_report", source: "insight", traceId, payload: { text: insight } });
    return insight;
  } catch (error) {
    logger.warn("Insight could not be written", { error });
    return null;
  }
};
