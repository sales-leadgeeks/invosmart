# 23. The Dashboard Is a Living Surface

## Status
Accepted (2026-12-25). Supersedes [022](022-dashboard-cards-and-guide.md). For the dashboard only, it replaces the flat papers of [020](020-nota-book-design.md). Extended to every page by [024](024-living-surface-everywhere.md).

## Context
The dashboard had white cards, thin borders and plain colors, with animation on top of them. It moved, but it still looked flat in a still picture.

## Decision
- **Materials instead of fills.** `app/living-surface.css` has twelve: ground, raised card, color card, glass, well, gloss button, icon tile, tube, dial, stack, night panel, gradient ink. Each part of the page has one, and neighbours never share it.
- That file is not edited, except for its variables. What the product adds is in `app/living-surface.theme.css`.
- **The hues follow the ink** a person picked on the theme page, from four sets that dark text can be read on. The choice would otherwise stop working on the page they see most.
- **One object with volume**, a nota pad with a coin, replaces the calendar and the guide of ADR 022. The lit tile in the night panel now says what comes next.
- **The frame takes part**: on this page the menu lies on the same ground. Every other page keeps its paper.
- **The scene is in CSS** as far as it can be, and a session cookie says that it has played, because the server has to know that before the first frame.
- The motion kit stays, with `ring` in place of `press`.

## Consequences
### Positive
* The page has one clear center, and looks finished before anything moves.
* No new library, no WebGL, no `backdrop-filter`.

### Negative / Trade-offs
* The dashboard and the other pages look like two designs. If this one stays, the lists should follow.
* Text on gradients cannot be checked from tokens. The automatic accessibility check skips it, so a change of the hues needs a measurement on pixels.
* The stylesheet of the materials is loaded on every page, about 2 kB compressed.
* `living-surface.css` turns off transitions with less motion for every class that contains `ls-`, which also matches Tailwind's `grid-cols-*`. That is harmless here, because those elements have none that matter.
