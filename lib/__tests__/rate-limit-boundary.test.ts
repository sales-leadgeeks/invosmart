import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearApiRateLimits,
  consumeApiRateLimit,
  isRateLimited,
  rateLimitHeaders,
} from "@/lib/api-v1/rate-limit";
import { clearRateLimiters, rateLimit } from "@/lib/rate-limit";
import { FakeRedis } from "@/test/mocks/fake-redis";

const { redisRef } = vi.hoisted(() => ({
  redisRef: { current: null as unknown },
}));

vi.mock("@/lib/redis", () => ({
  getRedis: () => redisRef.current,
}));

beforeEach(() => {
  redisRef.current = null;
  clearApiRateLimits();
  clearRateLimiters();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const sendApiRequests = async (count: number, limit: number) => {
  const states = [];
  for (let i = 0; i < count; i += 1) {
    states.push(await consumeApiRateLimit("key-a", "invoices:list", limit, 1_000 + i));
  }
  return states;
};

describe("api-v1 rate limit boundary", () => {
  it.each([
    ["process-local", () => null],
    ["Redis", () => new FakeRedis()],
  ])("admits exactly `limit` requests per window and refuses the next (%s)", async (_name, makeRedis) => {
    redisRef.current = makeRedis();
    const limit = 3;
    const states = await sendApiRequests(limit + 1, limit);

    expect(states.map(isRateLimited)).toEqual([false, false, false, true]);
    expect(states.map((state) => rateLimitHeaders(state)["x-ratelimit-remaining"])).toEqual(["2", "1", "0", "0"]);
    expect(rateLimitHeaders(states[limit])["x-ratelimit-limit"]).toBe(String(limit));
  });

  it("admits 120 requests with the default limit", async () => {
    const states = [];
    for (let i = 0; i < 121; i += 1) {
      states.push(await consumeApiRateLimit("key-b", "invoices:list", undefined, 1_000));
    }
    expect(states.slice(0, 120).every((state) => !isRateLimited(state))).toBe(true);
    expect(states[119].limit).toBe(120);
    expect(states[119].remaining).toBe(0);
    expect(isRateLimited(states[120])).toBe(true);
  });
});

describe("app rate limit (lib/rate-limit.ts)", () => {
  const from = (address: string) => new NextRequest("http://localhost/api/clients", { headers: { "x-forwarded-for": address } });
  const send = async (count: number, ...args: Parameters<typeof rateLimit>) => {
    const statuses: number[] = [];
    for (let i = 0; i < count; i += 1) statuses.push((await rateLimit(...args))?.status ?? 200);
    return statuses;
  };

  it("admits 10 registrations per address and minute and answers 429 with Retry-After for the 11th", async () => {
    expect(await send(11, from("10.0.0.7"), "auth")).toEqual([...Array(10).fill(200), 429]);
    const refused = await rateLimit(from("10.0.0.7"), "auth");
    expect(await refused?.json()).toMatchObject({ code: "RATE_LIMITED" });
    expect(Number(refused?.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(Number(refused?.headers.get("Retry-After"))).toBeLessThanOrEqual(60);
    expect(await rateLimit(from("10.0.0.8"), "auth")).toBeNull();
  });

  it("counts a signed-in route per user, whatever the address", async () => {
    const statuses = await send(20, from("10.0.0.7"), "export", { userId: "a" });
    expect(statuses.every((status) => status === 200)).toBe(true);
    expect((await rateLimit(from("10.0.0.99"), "export", { userId: "a" }))?.status).toBe(429);
    expect(await rateLimit(from("10.0.0.7"), "export", { userId: "b" })).toBeNull();
  });

  it("leaves room for everyday work: 200 requests a minute to one list pass", async () => {
    expect((await send(200, from("10.0.0.7"), "invoices", { userId: "a" })).includes(429)).toBe(false);
  });

  it("shares the count through Redis and keeps counting on its own when Redis fails", async () => {
    const redis = new FakeRedis();
    redisRef.current = redis;
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await send(6, from("10.0.0.7"), "auth");
    clearRateLimiters(); // another instance has no process-local count
    expect(await send(5, from("10.0.0.7"), "auth")).toEqual([200, 200, 200, 200, 429]);
    redis.failing = true;
    expect(await send(11, from("10.0.0.7"), "auth")).toEqual([...Array(10).fill(200), 429]);
  });

  it.each([
    ["addresses of one IPv6 /64", "2001:db8:1:2::1", "2001:db8:1:2:ffff:ffff:ffff:ffff", true],
    ["addresses of two IPv6 networks", "2001:db8:1:2::1", "2001:db8:1:3::1", false],
    ["two IPv4 addresses", "192.0.2.1", "192.0.2.2", false],
    ["two IPv4-mapped addresses", "::ffff:192.0.2.1", "::ffff:192.0.2.2", false],
  ])("treats %s as one caller: %s and %s -> %s", async (_label, first, second, shared) => {
    await send(10, from(first), "auth");
    expect((await rateLimit(from(second), "auth"))?.status ?? 200).toBe(shared ? 429 : 200);
  });
});
