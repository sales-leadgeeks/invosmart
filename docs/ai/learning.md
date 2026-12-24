# Learning and recovery

Learning measures what a finished recommendation did to its page. Recovery withdraws the harmful ones.

## Measuring

[`lib/ai/learning.ts`](../../lib/ai/learning.ts), run by the [autonomy loop](./autonomy.md) or by **Measure now** on `/devtools/ai-learning` (`POST /api/devtools/learning`):

- A recommendation is measured once, when it has been live for at least 24 hours (`appliedAt`).
- `compareRoute()` reads p95 LCP and INP of the route from PostHog for the same time before and after that moment, at most 7 days on each side.
- `deltaImpact` is the mean improvement of the two: `0.1` means 10% faster, `-0.1` 10% slower. It needs 50 page loads on both sides. A change that still lacks them after 8 days stays unmeasured, and the page says so.
- The result is stored on the recommendation (`deltaImpact`, `evaluatedAt`) together with an `evaluation` event.

What earlier changes achieved per route is computed from these rows when it is needed (`listRouteResults`, `measuredImpactByRoute`), so there is no second copy that could be lost or go stale.

## Withdrawing

[`lib/ai/recoveryAgent.ts`](../../lib/ai/recoveryAgent.ts) marks a change that made its page 5% slower or worse as withdrawn. This is an [automated action](./governance.md#tindakan-otomatis): recorded, reversible, and not repeated after an operator reverts it. The code change itself has to be undone by a developer.

It also warns the operators when the trust score falls by a tenth or more between two runs.

## Summary in words

When an operator starts the measurement and an AI key is set, [`lib/ai/insightAgent.ts`](../../lib/ai/insightAgent.ts) summarises the new results in the operator's language. The loop does not call the model.
