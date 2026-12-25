# 20. The Interface Is a Nota Book

## Status
Accepted (2026-12-25). Supersedes [019](019-plain-design-system.md). Extended by [021](021-drawings-and-lottie.md). Its papers, flat sheets and perforation are replaced by [024](024-living-surface-everywhere.md).

## Context
ADR 019 removed the decoration and left a correct but interchangeable interface: indigo on near-black, equal cards, pills and icons ([UI_AUDIT.md](../UI_AUDIT.md)). It could have been any product, and it did not help with the question people have about an invoice: did it leave, and what do I still hold?

## Decision
- **Paper carries meaning.** The background of a page is one of four papers: the original, your copy, the copy for the books, and the office copy for the operator. An invoice changes paper when it is issued.
- **One ink.** Labels, rules and actions are printed in the color a person picked; what was written is near black. There is no gray.
- **No cards.** One sheet per page, divided by rules.
- **One signature movement**: tearing off the original when it is issued. All other motion follows shared tokens and has a stated job.
- **Archivo** replaces Plus Jakarta Sans, for its tabular figures and its narrow cut, which keeps long rupiah amounts on one line.
- What ADR 019 decided about semantic tokens, contrast derived from any chosen color, native elements, no UI library and checks by machines stays.

Details: [DESIGN.md](../DESIGN.md).

## Consequences
### Positive
* The state of a document is visible before a word is read, and the word still says it.
* Pages have an order again: one large thing, then the rest.

### Negative / Trade-offs
* Four papers in two modes mean that every text color has to pass on eight backgrounds; a test checks them.
* A new page has to belong to a paper (`components/layout/paper.ts`).
* Accounts that never saved a theme change from dark indigo to light blue. Those that saved one keep it.
