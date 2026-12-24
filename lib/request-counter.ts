import type { Redis } from "@upstash/redis";

import { getRedis } from "@/lib/redis";

export type RequestCount = {
  limit: number;
  /** Counted after this request: 0 is the last allowed one, below 0 is refused. */
  remaining: number;
  resetAt: number;
};

type Entry = { count: number; resetAt: number };

const DEFAULT_WINDOW_MS = 60_000;
const MAX_ENTRIES = 10_000;
const EVICTION_INTERVAL_MS = 60_000;

const entries = new Map<string, Entry>();
let lastEviction = Date.now();

const evictExpired = (now: number): void => {
  if (now - lastEviction < EVICTION_INTERVAL_MS && entries.size <= MAX_ENTRIES) return;
  lastEviction = now;
  for (const [key, entry] of entries) {
    if (entry.resetAt <= now) entries.delete(key);
  }
  const keys = entries.keys();
  while (entries.size > MAX_ENTRIES) entries.delete(keys.next().value!);
};

const countLocal = (key: string, limit: number, windowMs: number, now: number): RequestCount => {
  evictExpired(now);
  const existing = entries.get(key);
  const entry = !existing || existing.resetAt <= now ? { count: 0, resetAt: now + windowMs } : existing;
  entry.count += 1;
  entries.set(key, entry);
  return { limit, remaining: limit - entry.count, resetAt: entry.resetAt };
};

const redisKey = (key: string, windowMs: number, now: number) => `ratelimit:${key}:${Math.floor(now / windowMs)}`;

/**
 * Fixed window aligned to the clock, so every instance agrees on the window
 * without reading a TTL back. The key embeds the window index, so refreshing
 * its expiry on every hit is harmless and avoids a separate first-hit branch.
 */
const countShared = async (redis: Redis, key: string, limit: number, windowMs: number, now: number): Promise<RequestCount> => {
  const name = redisKey(key, windowMs, now);
  const [count] = await redis.pipeline().incr(name).pexpire(name, windowMs * 2).exec<[number, number]>();
  return { limit, remaining: limit - Number(count), resetAt: (Math.floor(now / windowMs) + 1) * windowMs };
};

/**
 * Counts one request against `key`. The count is shared through Redis when it
 * is configured. Without Redis, or when it does not answer, the process counts
 * on its own: an outage of the limiter neither blocks everyone nor lets
 * everyone through.
 */
export const countRequest = async (
  key: string,
  limit: number,
  windowMs: number = DEFAULT_WINDOW_MS,
  now: number = Date.now(),
): Promise<RequestCount> => {
  const redis = getRedis();
  if (redis) {
    try {
      return await countShared(redis, key, limit, windowMs, now);
    } catch (error) {
      console.warn("[rate-limit] Redis is unavailable; counting in this process.", error instanceof Error ? error.message : error);
    }
  }
  return countLocal(key, limit, windowMs, now);
};

/** Starts the count of `key` over. A count that cannot be reached ends by itself. */
export const forgetRequests = async (key: string, windowMs: number = DEFAULT_WINDOW_MS, now: number = Date.now()): Promise<void> => {
  entries.delete(key);
  await getRedis()
    ?.del(redisKey(key, windowMs, now))
    .catch(() => undefined);
};

export const isOverLimit = ({ remaining }: RequestCount): boolean => remaining < 0;

export const clearRequestCounts = () => entries.clear();
