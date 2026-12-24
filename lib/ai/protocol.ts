import { z } from "zod";

export const agentRoleSchema = z.enum(["optimizer", "learning", "governance", "insight", "recovery", "federation"]);
export type AgentRole = z.infer<typeof agentRoleSchema>;

/** Stored with every event. Governance outranks the agents it limits. */
export const agentPriority: Record<AgentRole, number> = {
  governance: 90,
  recovery: 85,
  optimizer: 75,
  learning: 60,
  insight: 45,
  federation: 35,
};

const share = z.number().min(0).max(1);

export const trustReportSchema = z.object({
  trustScore: z.number().min(0).max(100),
  successRate: share,
  withdrawnRate: share,
  blockedRate: share,
  recommendations: z.number().int().min(0),
});

/**
 * What agents tell each other and the operator (Multi-Agent Protocol, ADR 003).
 * `traceId` groups the events about one recommendation, experiment or run.
 */
export const agentEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("recommendation"),
    source: z.literal("optimizer"),
    traceId: z.string().min(1),
    payload: z.object({ recommendationId: z.string().min(1), route: z.string().min(1), confidence: share }),
  }),
  z.object({
    type: z.literal("policy_update"),
    source: z.literal("governance"),
    traceId: z.string().min(1),
    payload: z.object({
      recommendationId: z.string().min(1),
      route: z.string().min(1),
      status: z.enum(["ALLOWED", "REVIEW", "BLOCKED"]),
      reasons: z.array(z.string()),
    }),
  }),
  z.object({
    type: z.literal("evaluation"),
    source: z.literal("learning"),
    traceId: z.string().min(1),
    payload: z.object({ recommendationId: z.string().min(1), route: z.string().min(1), impact: z.number() }),
  }),
  z.object({
    type: z.literal("insight_report"),
    source: z.literal("insight"),
    traceId: z.string().min(1),
    payload: z.object({ text: z.string().min(1) }),
  }),
  z.object({
    type: z.literal("recovery_action"),
    source: z.literal("recovery"),
    traceId: z.string().min(1),
    payload: z.object({
      action: z.enum(["withdraw", "alert"]),
      recommendationId: z.string().optional(),
      trustBefore: z.number().optional(),
      trustAfter: z.number().optional(),
    }),
  }),
  z.object({
    type: z.literal("trust_report"),
    source: z.literal("governance"),
    traceId: z.string().min(1),
    payload: trustReportSchema,
  }),
  z.object({
    type: z.literal("federation_sync"),
    source: z.literal("federation"),
    traceId: z.string().min(1),
    payload: z.object({ direction: z.enum(["sent", "received"]), peer: z.string().min(1), delivered: z.boolean() }),
  }),
]);

export type AgentEvent = z.infer<typeof agentEventSchema>;
export type AgentEventType = AgentEvent["type"];
