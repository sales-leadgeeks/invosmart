import { OptimizationStatus, PolicyStatus } from "@prisma/client";

import { firstParam, type SearchParams } from "@/lib/lists";

import type { RecommendationFilter } from "./optimizer";

const DAY = 86_400_000;

const pick = <Value extends string>(values: Record<string, Value>, value: string | undefined): Value | undefined =>
  Object.values(values).find((candidate) => candidate === value);

const day = (value: string | undefined): Date | undefined => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value ?? "") ? new Date(`${value}T00:00:00Z`) : undefined;
  return date && !Number.isNaN(date.getTime()) ? date : undefined;
};

/** The filters in the address of the page and of its export; days are UTC. */
export const parseRecommendationFilter = (params: SearchParams): RecommendationFilter => {
  const until = day(firstParam(params.to));
  return {
    q: firstParam(params.q)?.trim().slice(0, 200) || undefined,
    status: pick(OptimizationStatus, firstParam(params.status)),
    policyStatus: pick(PolicyStatus, firstParam(params.policy)),
    from: day(firstParam(params.from)),
    until: until && new Date(until.getTime() + DAY),
  };
};
