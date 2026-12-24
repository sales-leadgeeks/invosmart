import { agentDb } from "./agent-db";
import { trustReportSchema } from "./protocol";

import type { z } from "zod";

export type TrustReport = z.output<typeof trustReportSchema>;

const WINDOW_DAYS = 90;

/** 0 to 100: half for suggestions that were done and kept, the rest for few withdrawals and few blocked ones. */
export const calculateTrustScore = ({ successRate, withdrawnRate, blockedRate }: Pick<TrustReport, "successRate" | "withdrawnRate" | "blockedRate">): number =>
  Math.round(successRate * 50 + (1 - withdrawnRate) * 30 + (1 - blockedRate) * 20);

/** Null until an operator has decided on a suggestion: without data there is no score. */
export const getTrustReport = async (now = new Date()): Promise<TrustReport | null> => {
  const groups = await agentDb.optimizationLog.groupBy({
    by: ["status", "rollback", "policyStatus"],
    where: { createdAt: { gte: new Date(now.getTime() - WINDOW_DAYS * 86_400_000) } },
    _count: { _all: true },
  });
  const count = (matches: (group: (typeof groups)[number]) => boolean) =>
    groups.filter(matches).reduce((sum, group) => sum + group._count._all, 0);

  const recommendations = count(() => true);
  const kept = count(({ status }) => status === "APPLIED");
  const withdrawn = count(({ rollback }) => rollback);
  const decided = count(({ status }) => status !== "PENDING");
  if (decided === 0) return null;

  const rates = {
    successRate: kept / decided,
    withdrawnRate: withdrawn === 0 ? 0 : withdrawn / (kept + withdrawn),
    blockedRate: count(({ policyStatus }) => policyStatus === "BLOCKED") / recommendations,
  };
  return { ...rates, recommendations, trustScore: calculateTrustScore(rates) };
};
