import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getRedis } from "@/lib/redis";

const VARIABLES = ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN"];

beforeEach(() => VARIABLES.forEach((name) => vi.stubEnv(name, "")));
afterEach(() => vi.unstubAllEnvs());

describe("getRedis", () => {
  it("treats blank and half-set variables as not configured", () => {
    expect(getRedis()).toBeNull();
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "   ");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "  ");
    expect(getRedis()).toBeNull();
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.test");
    expect(getRedis()).toBeNull();
  });

  it("returns one client per configuration, also with the Vercel KV names", () => {
    vi.stubEnv("KV_REST_API_URL", "https://kv.example.test");
    vi.stubEnv("KV_REST_API_TOKEN", "token");
    const client = getRedis();
    expect(client).not.toBeNull();
    expect(getRedis()).toBe(client);
  });
});
