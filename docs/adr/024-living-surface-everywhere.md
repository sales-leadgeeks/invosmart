# 24. Every Page Is a Living Surface

## Status
Accepted (2026-12-25). Extends [023](023-living-surface-dashboard.md) from the dashboard to the whole product. Replaces the colored papers, the flat sheets and the perforation of [020](020-nota-book-design.md); its concept, type, voice and the tear stay.

## Context
After ADR 023 the dashboard and the other pages looked like two products. The papers (white, pink, yellow, gray) said which copy of a document a page is, but on a page of one color there is no room for a second material, and a pink page next to a blue and violet dashboard did not belong to it.

## Decision
- **The shared parts carry the look.** `Section`, `Table`, `Button`, the fields, dialogs and lists have their material built in, so a page is composed and not styled. New: `AmountCard`, `ListCard`, `Rows`.
- **One ground for every page**, one layer of the size of the window. Painted over the length of the landing page it delayed the first paint on a slow phone from 0.6 to 1.4 seconds. The papers, `components/layout/paper.ts` and their tokens are gone. Whether a document is a draft or issued is said by its state, as before.
- **The colored card is for the one amount a page is about**; a page without one has none. The dark panel is for what to do with the page. Both at most once.
- **Lists, forms and long text stay calm**: a raised card, rows and fields pressed in.
- **Pink and yellow remain on the landing page only**, as two sheets, because its words speak of the pink and the yellow copy.
- **Every drawing uses the three hues** of the page as gradients.
- `lib/theme/colors.ts` works out the ink against every surface that text can lie on, instead of four papers.

## Consequences
### Positive
* One look, and one place to change it.
* Less code per page: borders, rules and gaps are no longer repeated.

### Negative / Trade-offs
* The color of a page no longer tells what kind of page it is.
* Cards take room: on a phone the margins had to become smaller so that tables still fit.
* Text on gradients is outside of what the automatic accessibility check can see. A change of a hue needs a measurement on pixels, now on more pages.
* `app/living-surface.css` is not in a cascade layer, so a utility that should win over it needs `!`.
