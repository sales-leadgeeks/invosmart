import { clearRequestCounts, countRequest, isOverLimit, type RequestCount } from "@/lib/request-counter";

export type ApiRateLimitState = RequestCount;

const DEFAULT_LIMIT = 120;

export const consumeApiRateLimit = (
  identifier: string,
  bucket: string,
  limit = DEFAULT_LIMIT,
  now = Date.now(),
  windowMs?: number,
): Promise<ApiRateLimitState> => countRequest(`api-v1:${bucket}:${identifier}`, limit, windowMs, now);

export const isRateLimited = isOverLimit;

export const rateLimitHeaders = (state: ApiRateLimitState) => ({
  "x-ratelimit-limit": String(state.limit),
  "x-ratelimit-remaining": String(Math.max(0, state.remaining)),
  "x-ratelimit-reset": String(Math.ceil(state.resetAt / 1000)),
});

export const clearApiRateLimits = clearRequestCounts;
