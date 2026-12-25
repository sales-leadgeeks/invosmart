import { db, uid } from "./fixtures";

/** Adding a table here hands it to the agents: check that no customer can see or miss what they change in it. */
export const AGENT_TABLES = [
  "AgentEventLog",
  "AiAutoAction",
  "AutonomyLoopState",
  "ContentExperiment",
  "ContentVariant",
  "ExplanationLog",
  "FederationInboundEvent",
  "FederationMetrics",
  "OptimizationLog",
  "VariantMetric",
];

const HOUR = 3_600_000;

type Recommendation = Partial<{ route: string; status: "PENDING" | "APPLIED" | "REJECTED"; appliedHoursAgo: number; impact: number; policyStatus: "ALLOWED" | "REVIEW" | "BLOCKED" }>;

/** A suggestion of the optimizer; with `impact` it has been measured already. */
export const createRecommendation = ({ route = `/page-${uid()}`, status = "PENDING", appliedHoursAgo, impact, policyStatus = "ALLOWED" }: Recommendation = {}) =>
  db.optimizationLog.create({
    data: {
      route,
      change: "Load the search later.",
      impact: "The text appears sooner.",
      confidence: 0.8,
      status,
      policyStatus,
      appliedAt: appliedHoursAgo === undefined ? null : new Date(Date.now() - appliedHoursAgo * HOUR),
      ...(impact === undefined ? {} : { deltaImpact: impact, evaluatedAt: new Date(Date.now() - HOUR) }),
    },
  });

type VariantTotals = { impressions: number; conversions: number };

export const createExperiment = (totals: VariantTotals[], status: "running" | "completed" = "running") =>
  db.contentExperiment.create({
    data: {
      contentId: 1,
      axis: "HOOK",
      status,
      variants: {
        create: totals.map(({ impressions, conversions }, index) => ({
          variantKey: index === 0 ? "baseline" : `variant-${index}`,
          payload: { hook: `Text ${index}` },
          metrics: { create: { impressions, conversions, clicks: conversions } },
        })),
      },
    },
    include: { variants: { orderBy: { id: "asc" } } },
  });

/** Leaves the tables of the agents empty, so that a test sees only its own rows. */
export const clearAgentData = async () => {
  await db.aiAutoAction.deleteMany();
  await db.contentExperiment.updateMany({ data: { winnerVariantId: null } });
  await db.contentExperiment.deleteMany();
  await db.optimizationLog.deleteMany();
  await db.agentEventLog.deleteMany();
  await db.federationInboundEvent.deleteMany();
  await db.federationMetrics.deleteMany();
  await db.autonomyLoopState.deleteMany();
};
