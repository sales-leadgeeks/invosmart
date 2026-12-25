# 22. The Dashboard Is the Desk: Cards, a Guide and a Motion Kit

## Status
Superseded by [023](023-living-surface-dashboard.md) (2026-12-25). Extended [020](020-nota-book-design.md) and [021](021-drawings-and-lottie.md). For the dashboard only, it replaces "there are no cards" and its pink paper.

## Context
People see the dashboard first and most often. It answered "who owes me?", but it did not say what to do about it: it had no main action, and a late invoice was one of several equal links on one pink sheet.

## Decision
- The page has one sentence: this is what you are owed, and this is the one thing to do next.
- **The dashboard is white**, because it is not a copy of anything. What lies on it are cards: white on white with a wide soft shadow, and an edge in the dark.
- **One main button**: open the invoice that is overdue the longest, else start the next setup step, else write a new invoice. All three pages existed; the dashboard only links to them.
- **A guide**, our own drawing in the style of the others, stands next to that button.
- **A motion kit** (`src/motion/living-ui.js`), a plain JavaScript module on the Web Animations API without dependencies. It has only the four functions that this scene uses.

## Consequences
### Positive
* The page leads to an action, in every state of a workspace.
* No new dependency.

### Negative / Trade-offs
* The dashboard looks different from the lists: round and white next to straight and colored.
* The kit has its own durations and curves next to `lib/motion/tokens.ts`. They are for a scene; everything else keeps the tokens.
* `sessionStorage` remembers what was next, so that the long version plays once per session.
