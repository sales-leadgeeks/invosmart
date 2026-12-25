import { agentDb, type AgentTx } from "./agent-db";
import { agentEventSchema, agentPriority, type AgentEvent, type AgentEventType, type AgentRole } from "./protocol";

const summaryOf = ({ type, payload }: AgentEvent): string => {
  switch (type) {
    case "recommendation":
    case "policy_update":
    case "evaluation":
      return payload.route;
    case "insight_report":
      return payload.text;
    case "recovery_action":
      return payload.action;
    case "trust_report":
      return String(payload.trustScore);
    case "federation_sync":
      return payload.peer;
  }
};

/** Validates and stores an event. PostgreSQL is the only stream: every instance reads the same one. */
export const dispatchEvent = async (event: AgentEvent, tx: Pick<AgentTx, "agentEventLog"> = agentDb): Promise<void> => {
  const parsed = agentEventSchema.parse(event);
  await tx.agentEventLog.create({
    data: {
      traceId: parsed.traceId,
      eventType: parsed.type,
      sourceAgent: parsed.source,
      priority: agentPriority[parsed.source],
      summary: summaryOf(parsed),
      payload: parsed.payload,
      recommendationId: "recommendationId" in parsed.payload ? (parsed.payload.recommendationId ?? null) : null,
    },
  });
};

export type StoredAgentEvent = AgentEvent & { id: string; createdAt: Date };

type EventFilter = { types?: AgentEventType[]; since?: Date; limit?: number };

/** Newest first. Rows from before the current protocol do not parse and are left out. */
export const listEvents = async ({ types, since, limit = 50 }: EventFilter = {}): Promise<StoredAgentEvent[]> => {
  const rows = await agentDb.agentEventLog.findMany({
    where: { eventType: types ? { in: types } : undefined, createdAt: since ? { gte: since } : undefined },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });
  return rows.flatMap(({ id, createdAt, eventType, sourceAgent, traceId, payload }) => {
    const parsed = agentEventSchema.safeParse({ type: eventType, source: sourceAgent, traceId, payload });
    return parsed.success ? [{ ...parsed.data, id, createdAt }] : [];
  });
};

/** When each agent last did something. */
export const lastActivity = async (): Promise<Partial<Record<AgentRole, Date>>> => {
  const rows = await agentDb.agentEventLog.groupBy({ by: ["sourceAgent"], _max: { createdAt: true } });
  return Object.fromEntries(rows.map(({ sourceAgent, _max }) => [sourceAgent, _max.createdAt]));
};
