import { db, type Db } from "@/lib/db";

/**
 * The only database client the agents have (docs/ai/governance.md). It knows
 * the tables of the agents and nothing else: no invoice, payment, credit note,
 * quote, expense, client, reminder, tax setting or number can be read or
 * written with it, whatever an agent or a model decides. Raw SQL is refused
 * too, as it could reach any table.
 *
 * test/integration/db/agent-db.test.ts keeps the list closed, and
 * lib/__tests__/agent-boundaries.test.ts that no agent module imports the full
 * client.
 */
const AGENT_MODELS = [
  "OptimizationLog",
  "ExplanationLog",
  "AgentEventLog",
  "AiAutoAction",
  "AutonomyLoopState",
  "ContentExperiment",
  "ContentVariant",
  "VariantMetric",
  "FederationMetrics",
  "FederationInboundEvent",
] as const;

type AgentModel = (typeof AGENT_MODELS)[number];

const allowed: ReadonlySet<string> = new Set(AGENT_MODELS);

export class AgentAccessError extends Error {
  constructor(model: string | undefined, operation: string) {
    super(`Agents may not run ${operation} on ${model ?? "raw SQL"}`);
    this.name = "AgentAccessError";
  }
}

const restricted = db.$extends({
  name: "agent-access",
  query: {
    async $allOperations({ model, operation, args, query }) {
      const auditEntry = model === "AuditLog" && operation === "create" && isPlainAuditEntry(args);
      if (!auditEntry && (!model || !allowed.has(model))) throw new AgentAccessError(model, operation);
      return query(args);
    },
  },
});

/** AuditLog is append-only for agents, and its link to a user must not become a way to change that user. */
const isPlainAuditEntry = (args: unknown): boolean => {
  const { data, ...rest } = args as { data?: Record<string, unknown> };
  return Object.keys(rest).length === 0 && data !== undefined && !("user" in data);
};

type AgentDelegates = Pick<Db, Uncapitalize<AgentModel>> & { auditLog: Pick<Db["auditLog"], "create"> };

export type AgentTx = AgentDelegates;
export type AgentDb = AgentDelegates & { $transaction: <T>(run: (tx: AgentTx) => Promise<T>) => Promise<T> };

export const agentDb = restricted as unknown as AgentDb;
