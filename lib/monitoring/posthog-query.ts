import { z } from "zod";

import { DomainError } from "@/lib/errors";
import { logger } from "@/lib/logger";

const TIMEOUT_MS = 15_000;

const responseSchema = z.object({ results: z.array(z.array(z.unknown())) });

/** Reading needs a personal key with the "Query Read" scope; recording events uses the project key. */
export const isPerformanceDataConfigured = (): boolean => Boolean(process.env.POSTHOG_API_KEY && process.env.POSTHOG_PROJECT_ID);

type HogqlQuery = { name: string; sql: string; /** Referenced as `{name}` in the SQL. */ values?: Record<string, string> };

/**
 * Runs one HogQL query (https://posthog.com/docs/api/queries) and returns its
 * rows. Every failure has a code that the page can explain; there are no
 * substitute numbers.
 */
export const queryPosthog = async <Row extends z.ZodType>({ name, sql, values }: HogqlQuery, row: Row): Promise<Array<z.output<Row>>> => {
  if (!isPerformanceDataConfigured()) throw new DomainError("PERFORMANCE_NOT_CONFIGURED", "PostHog queries are not configured", 503);
  const host = (process.env.POSTHOG_API_HOST || "https://app.posthog.com").replace(/\/+$/, "");
  try {
    const response = await fetch(`${host}/api/projects/${encodeURIComponent(process.env.POSTHOG_PROJECT_ID!)}/query/`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.POSTHOG_API_KEY}` },
      body: JSON.stringify({ query: { kind: "HogQLQuery", query: sql, values }, name: `invosmart ${name}` }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`PostHog answered ${response.status}`);
    return z.array(row).parse(responseSchema.parse(await response.json()).results);
  } catch (error) {
    logger.warn("Performance data could not be read", { query: name, error });
    throw new DomainError("PERFORMANCE_UNAVAILABLE", "PostHog did not answer the query", 502);
  }
};
