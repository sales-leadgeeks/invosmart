import { Redis } from "@upstash/redis";

import { logger } from "@/lib/logger";

const REQUEST_TIMEOUT_MS = 1_000;

let client: { url: string; token: string; redis: Redis } | null = null;
let warned = false;

/**
 * Shared Upstash client for state that must hold across serverless instances
 * (rate limits, idempotency keys, caches, the agent stream). Returns null when
 * Redis is not configured, and a blank variable counts as not configured:
 * `Redis.fromEnv()` would accept it and then hang on every request.
 */
export const getRedis = (): Redis | null => {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim() || process.env.KV_REST_API_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || process.env.KV_REST_API_TOKEN?.trim();

  if (!url || !token) {
    if (process.env.NODE_ENV === "production" && !warned) {
      warned = true;
      logger.warn("Upstash Redis is not configured; rate limits, idempotency keys and caches are per process");
    }
    return null;
  }

  if (client?.url !== url || client.token !== token) {
    client = {
      url,
      token,
      redis: new Redis({
        url,
        token,
        // Fail fast so callers can degrade or answer 503 within the function budget
        // instead of sitting through the client's default ~4s retry backoff.
        retry: { retries: 1, backoff: () => 100 },
        // A signal factory (not a shared signal) makes the client throw on timeout
        // rather than returning a fabricated successful response.
        signal: () => AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }),
    };
  }
  return client.redis;
};
