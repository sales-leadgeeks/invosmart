# 18. AI Agents: Opt-in, One Ledger of Actions, State in PostgreSQL

## Status
Accepted (2026-12-24). Supersedes [ADR 004](004-upstash-redis-event-bus.md), [ADR 009](009-autonomous-loop-adaptive-scaling.md) and [ADR 013](013-linucb-content-selection.md). Amends [ADR 003](003-multi-agent-map-protocol.md) (no conflict resolver), [ADR 010](010-federation-protocol-cross-tenant.md) (one event type) and [ADR 016](016-autonomy-loop-cron-scheduling.md) (fixed interval, no timer in development).

## Context
The six agents were on unless switched off, and a review found that they claimed more than they did:

- Recovery logged "rollback" without rolling anything back. "Applied" schedule updates changed nothing, and reverting one only changed its label.
- Numbers were invented: a fixed latency of 250 ms fed the scaler, the variant "confidence" depended only on how many reports had come in and not on their results, the sample size of an automatic decision was derived from that confidence, a trust score of 100 was shown without any data, and the performance page drew generated curves.
- The optimizer queried PostHog and Sentry endpoints that do not exist, so it never received a metric.
- The event stream, the agent registry, the scaler state, the loop's history and everything federation peers had sent lived in process memory. Serverless instances do not share it and lose it.
- Several outputs had no consumer: agent priority weights, loop concurrency, conflict resolution, federated priorities and model updates.
- Any signed-in user could run experiments and revert automated actions, and the prefetch provider called the optimizer for everyone.

## Decision
- **Opt-in.** `ENABLE_AI_OPTIMIZER`, `ENABLE_AI_LEARNING`, `ENABLE_AI_AUTONOMY` and `ENABLE_AI_FEDERATION` are off unless `true`. The loop additionally starts paused.
- **One database client for agents.** `lib/ai/agent-db.ts` allows the agents' own tables and refuses every other model and raw SQL, for reading and writing. Two tests keep it closed.
- **One ledger.** An agent changes something only through `lib/ai/auto-actions.ts`: the change, an `AiAutoAction` row with the state before and after, and an `AuditLog` row are one transaction. Reverting restores the stored state, is idempotent, and refuses to overwrite later changes. An action that an operator reverted is not repeated.
- **State in PostgreSQL.** Events are read from `AgentEventLog`, which was already written; the Redis stream and its in-memory fallback are gone. Peer reports are stored with their payload. What learning knows about a route is computed from the recommendations.
- **Measured or absent.** Page speed comes from PostHog's query API over the events the app records. Effects are measured by comparing the same time before and after a change. A winner is decided by the Beta-Binomial model that the page shows. Without data there is no number.
- **Platform administrators only.** Everything under `/api/opt`, `/api/devtools`, `/devtools` and `/app/admin` acts on the deployment, not on a workspace.
- **Removed**: agent priorities, adaptive scaling, conflict resolution, LinUCB scoring, cross-content signals and automatic schedule updates, text templates for variants, fallback recommendations and explanations, payload encryption between peers, and predictive prefetching.

Rejected: keeping Redis as the stream with PostgreSQL behind it (two copies, and Redis is optional); a deny-list of financial tables (a new table would be open by default); dropping the unused tables in the same release (instances of the previous release still read them during a deploy).

## Consequences
### Positive
*   A new financial table is out of reach of the agents without anyone remembering it.
*   Every automated change can be explained and undone from one page.
*   Restarts, cold starts and overlapping crons do not lose or repeat anything.
*   A deployment that sets nothing runs no agent and shows no claims.

### Negative / Trade-offs
*   Deployments that relied on the old default must set the switches.
*   `AgentPriority`, `LearningProfile`, `RecoveryLog` and `GlobalContentSignal` stay in the schema, unused, until a later release drops them.
*   Federation peers must be upgraded together.
*   PostHog limits query API calls per project; the performance page makes three per view.
