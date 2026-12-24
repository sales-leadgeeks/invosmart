import { afterEach, describe, expect, it, vi } from "vitest";

import { compareVariants } from "@/lib/ai/bayesian-ab";
import { decidedWinner, resultsSchema, type ExperimentVariant } from "@/lib/ai/experiments";
import { isAgentEnabled } from "@/lib/ai/flags";
import { impactOf } from "@/lib/ai/learning";
import { adjustConfidence } from "@/lib/ai/optimizer";
import { evaluatePolicy } from "@/lib/ai/policy";
import { hasTrustDropped } from "@/lib/ai/recoveryAgent";
import { calculateTrustScore } from "@/lib/ai/trustScore";
import { summariseTrust } from "@/lib/federation/sync";

describe("agent switches", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([undefined, "", "false", "1", "yes"])("stays off when the setting is %j", (value) => {
    vi.stubEnv("ENABLE_AI_OPTIMIZER", value);
    vi.stubEnv("ENABLE_AI_AUTONOMY", value);
    expect(isAgentEnabled("optimizer")).toBe(false);
    expect(isAgentEnabled("autonomy")).toBe(false);
  });

  it("is on only for true, and each agent has its own", () => {
    vi.stubEnv("ENABLE_AI_LEARNING", "true");
    vi.stubEnv("ENABLE_AI_FEDERATION", undefined);
    expect(isAgentEnabled("learning")).toBe(true);
    expect(isAgentEnabled("federation")).toBe(false);
  });
});

describe("governance policy", () => {
  it.each(["/auth/login", "/api/invoices", "/app/admin", "/app/admin/uptime", "/devtools/perf"])("blocks %s, however sure the model is", (route) => {
    expect(evaluatePolicy({ route, confidence: 1 })).toEqual({ status: "BLOCKED", reasons: ["protected_route"] });
  });

  it("asks for a close look where customers work and when the model is unsure", () => {
    expect(evaluatePolicy({ route: "/app/invoices", confidence: 0.6 })).toEqual({ status: "REVIEW", reasons: ["signed_in_route", "low_confidence"] });
    expect(evaluatePolicy({ route: "/", confidence: Number.NaN })).toEqual({ status: "REVIEW", reasons: ["low_confidence"] });
  });

  it("allows public pages, and does not confuse /authors with /auth", () => {
    expect(evaluatePolicy({ route: "/authors", confidence: 0.7 })).toEqual({ status: "ALLOWED", reasons: [] });
  });
});

describe("trust score", () => {
  it("weighs kept, withdrawn and blocked suggestions", () => {
    expect(calculateTrustScore({ successRate: 1, withdrawnRate: 0, blockedRate: 0 })).toBe(100);
    expect(calculateTrustScore({ successRate: 0.5, withdrawnRate: 0.5, blockedRate: 0.25 })).toBe(55);
    expect(calculateTrustScore({ successRate: 0, withdrawnRate: 1, blockedRate: 1 })).toBe(0);
  });

  it("only counts a loss of a tenth as a drop, and needs both scores", () => {
    expect(hasTrustDropped(80, 72)).toBe(true);
    expect(hasTrustDropped(80, 73)).toBe(false);
    expect(hasTrustDropped(null, 10)).toBe(false);
    expect(hasTrustDropped(80, null)).toBe(false);
  });
});

describe("measured impact", () => {
  const measured = { samplesBefore: 100, samplesAfter: 100, lcpBefore: 4_000, lcpAfter: 3_000, inpBefore: 200, inpAfter: 210 };

  it("is the mean improvement of LCP and INP", () => {
    expect(impactOf(measured)).toBe(0.1);
    expect(impactOf({ ...measured, inpBefore: null })).toBe(0.25);
  });

  it("is unknown without enough visits on both sides or without values", () => {
    expect(impactOf({ ...measured, samplesBefore: 49 })).toBeNull();
    expect(impactOf({ ...measured, samplesAfter: 0 })).toBeNull();
    expect(impactOf({ ...measured, lcpBefore: 0, inpAfter: null })).toBeNull();
  });

  it("moves the model's confidence by at most ten points", () => {
    expect(adjustConfidence(0.8, undefined)).toBe(0.8);
    expect(adjustConfidence(0.8, -0.4)).toBe(0.7);
    expect(adjustConfidence(0.95, 0.3)).toBe(1);
  });
});

describe("experiments", () => {
  const variants = (...results: Array<[impressions: number, conversions: number]>): ExperimentVariant[] => {
    const samples = results.map(([impressions, conversions]) => ({ impressions, conversions }));
    const stats = compareVariants(samples);
    return samples.map((sample, index) => ({ id: index + 1, key: "", content: {}, explanation: null, results: { ...sample, clicks: 0, dwellMs: 0 }, stats: stats[index] }));
  };

  it("has a winner only when the numbers say so", () => {
    expect(decidedWinner(variants([1_000, 50], [1_000, 110]))?.id).toBe(2);
    expect(decidedWinner(variants([1_000, 50], [1_000, 52]))).toBeNull();
    expect(decidedWinner(variants([1_000, 50]))).toBeNull();
    expect(decidedWinner(variants([99, 1], [1_000, 400]))).toBeNull();
  });

  it("refuses more clicks or conversions than views", () => {
    const valid = { impressions: 10, clicks: 3, conversions: 1, dwellMs: 0 };
    expect(resultsSchema.safeParse(valid).success).toBe(true);
    expect(resultsSchema.safeParse({ ...valid, clicks: 11 }).success).toBe(false);
    expect(resultsSchema.safeParse({ ...valid, conversions: 11 }).success).toBe(false);
    expect(resultsSchema.safeParse({ ...valid, impressions: -1 }).success).toBe(false);
  });
});

describe("federated trust", () => {
  it("summarises odd and even numbers of deployments", () => {
    expect(summariseTrust([80])).toEqual({ average: 80, median: 80, deviation: 0 });
    expect(summariseTrust([90, 70])).toEqual({ average: 80, median: 80, deviation: 10 });
    expect(summariseTrust([90, 60, 30]).median).toBe(60);
  });
});
