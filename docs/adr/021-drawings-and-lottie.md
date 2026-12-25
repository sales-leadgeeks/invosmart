# 21. Drawings, Icons and Two Lottie Animations

## Status
Accepted (2026-12-25). Extends [020](020-nota-book-design.md) and replaces three of its decisions: no icons in the menu, no motion library, and the green office paper.

## Context
ADR 020 gave the interface an idea, paper and ink, but it was told in text and color only. It read as a form, not as something somebody had made. The question "what is this page for?" was answered by a word alone.

## Decision
- **Our own drawings** (`components/art`): the things on the desk of somebody who sends invoices, in one flat style and in the colors of the three sheets. They are code, so they follow the theme, need no request and no license.
- **Icons in the menu come back**, drawn in the same hand, each with one part that makes one small move on hover.
- **One signature movement on the landing page**: the things around the headline come together as the user scrolls, as a CSS scroll timeline with a static fallback.
- **`lottie-web`** (MIT), only its light SVG player, for two moments where several parts have to act together over time: an empty invoice list, and a payment that arrives. A script in the repository writes both files. CSS and SVG do everything else.
- **Three main colors**: ink, pink and yellow. The office paper is neutral now.
- **Three durations and one easing** for everything: 140, 220 and 400 ms.

## Consequences
### Positive
* Pages can be told apart before they are read, and an empty workspace is friendly.
* The first page of a visitor shows what the product does.

### Negative / Trade-offs
* One more dependency. It is in its own file, 46 kB, and loaded only when one of the two moments is shown.
* A new menu entry needs an icon, and a new empty list should have a drawing.
* Visitors whose browser has no scroll timelines see the finished scene, without the movement.
