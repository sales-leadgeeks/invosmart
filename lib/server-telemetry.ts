import { after } from "next/server";

import { logger } from "@/lib/logger";
import { redact } from "@/lib/redact";
import { RELEASE_TAG } from "@/lib/release";

const DELIVERY_TIMEOUT_MS = 3_000;

/** The project key; POSTHOG_API_KEY is a personal key and cannot record events. */
const projectKey = () =>
  (process.env.ENABLE_TELEMETRY ?? process.env.NEXT_PUBLIC_ENABLE_TELEMETRY) === "false"
    ? undefined
    : process.env.NEXT_PUBLIC_POSTHOG_KEY || undefined;

const endpoint = () =>
  `${process.env.NEXT_PUBLIC_POSTHOG_HOST || process.env.POSTHOG_API_HOST || "https://app.posthog.com"}/batch/`;

const deliver = async (apiKey: string, event: Record<string, unknown>) => {
  try {
    const response = await fetch(endpoint(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: apiKey, batch: [event] }),
      cache: "no-store",
      signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
    });
    if (!response.ok) logger.warn("Analytics event was refused", { event: event.event, status: response.status });
  } catch (error) {
    logger.warn("Analytics event could not be sent", { event: event.event, error });
  }
};

/**
 * Records a product event from server code: routes, webhooks, cron jobs and
 * scripts. It never throws and does not delay the response, but the function
 * stays alive until the event is sent. Without a PostHog key it does nothing.
 */
export async function captureServerEvent(
  event: string,
  properties: Record<string, unknown> = {},
  { distinctId = "system" }: { distinctId?: string } = {},
): Promise<void> {
  const apiKey = projectKey();
  if (!apiKey) return;

  const delivery = deliver(apiKey, {
    event,
    distinct_id: distinctId,
    timestamp: new Date().toISOString(),
    properties: {
      release: RELEASE_TAG,
      environment: process.env.NEXT_PUBLIC_SENTRY_ENV ?? process.env.NODE_ENV ?? "development",
      $process_person_profile: false,
      ...(redact(properties) as Record<string, unknown>),
    },
  });
  try {
    after(delivery);
  } catch {
    // No request to outlive (a script or a test): wait here instead.
    await delivery;
  }
}

export async function captureServerMetric(metric: string, value: number, properties?: Record<string, unknown>): Promise<void> {
  await captureServerEvent(metric, { value, ...properties });
}
