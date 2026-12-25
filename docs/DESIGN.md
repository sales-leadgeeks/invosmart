# InvoSmart design

## The concept: a nota book on a lit desk

InvoSmart is a nota book, the set of white, pink and yellow sheets that Indonesian shops write their bills on. On screen it lies on a lit desk: colored light in the corners, sheets that are raised, trays that are pressed in, and one glossy card with the number that the page is about.

It fits because the audience, freelancers and small businesses in Indonesia, has filled in such a set by hand, and because every page has one question to answer: how much, and what do I do now? The one colored card says how much. The one dark panel, or the one glossy button, is what to do. Everything else stays calm around them.

Assumptions made, because the brief was blank:

- **Audience and main action**: from `docs/PRD.md` and the landing page. The action is to send an invoice.
- **Feel**: rich where the money is, calm where people read and type.
- **Assets that stay**: the name. There was no logo, only an icon drawn by a script. The color and mode somebody picked on the theme page stay theirs.
- **Out of scope**: the PDFs and emails, which carry the branding of the workspace.

### Directions that were not chosen

1. **Kalender dinding**, the wall calendar of a shop: everything hangs on its due date. Rejected: clients, taxes and settings have no date, and any reminder app could wear it.
2. **Cap dan meterai**, rubber stamps and duty stamps as marks of state. Rejected: it only decorates the end of the story, and imitating a duty stamp is not ours to do. One stamp survived: "Paid", with its date.
3. **Rangkap tiga**, this one. It is the only one in which the material explains the state of the data.

## Materials

Every page is a living surface ([ADR 024](./adr/024-living-surface-everywhere.md)). `app/living-surface.css` has the materials and stays word for word as it is; only its variables change. `app/living-surface.theme.css` adds what the product needs: text colors inside a material, quiet pills, the dark theme, the pink and the yellow sheet of the landing page.

| Material | For | Component |
|---|---|---|
| `.ls-ground` | What every page lies on: light in the corners, a faint grid. One layer as large as the window, which stays while the page scrolls | `Ground`, in `app/layout.tsx` |
| `.ls-color` with `.ls-glass` inside | The one amount a page is about, and what belongs to it. At most one per page, and only for an amount (or the last call on the landing page) | `AmountCard`, `GlassFacts` |
| `.ls-card` | What can be read or filled in: a section, a dialog, a menu, a message | `Section`, `Dialog`, `Popover`, `Toast` |
| `.ls-card .ls-stack` | A collection: tabs, search and rows | `ListCard` |
| `.ls-well` | What lies in a card: rows, a chart, code. Also the section next to a raised one | `Table`, `Rows`, `Section sunk` |
| `.ls-night` | What is live, or what to do with the page. At most one per page | The next step on the dashboard, total and actions of the editor, paying or answering on a shared page, the actions for selected invoices |
| `.ls-btn` | The main action | `Button` |
| `.ls-card.pill` | Every other button | `Button variant="secondary"` |
| `.ls-tube`, `.ls-dial`, `.ls-icon`, `.ls-ink` | A share, progress, an icon tile, one word of a headline | `Tube`, `ShareBar`, `GlossLink`, `AccentTitle` |

- **Neighbours never share a material** when they lie side by side or belong to different subjects: a raised section, then a sunk one. A form with two parts, or a list of equal things, may repeat a card.
- **Tables, forms and long text stay calm.** No gradient behind a row or an input. A field is pressed in and has a rim of at least 3:1, because a shadow alone is not enough to find it.
- **Three neighbouring hues** follow the ink a person picked on the theme page: blue, green, red or violet (`surfaceSet` in `lib/theme/colors.ts`). Dark text can be read on each of them.
- **Dark**: near-black ground with the same lights, raised cards become night glass, the colored card stays.
- A well in a well is flat, so a `Table` can be used anywhere.
- The rules of `living-surface.css` are not in a layer, so they win over Tailwind's utilities. Overriding one needs `!`. `--r` sets the radius.
- No `backdrop-filter`, no WebGL. At most eight cards with a large shadow on a screen.

## Ink

| Token | Role | Light | Dark |
|---|---|---|---|
| `text` | Written: values, names, headings | `#14182b` | `#f3f4ff` |
| `primary-ink` (also `muted`) | Printed: labels, hints, rules, the current page | `#1b45ae` | `#d0dbf8` |
| `primary-fill`, `on-primary` | A small filled thing: a count, a check box, "Skip to content". The main button is `.ls-btn` | `#1b45ae`, white | the ink, `#0d1636` |
| `line`, `edge`, `example` | The ink, thinner: rules at 34 %; edges of controls from 40 % and examples in empty fields from 75 %, more where a chosen color needs it for 3:1 and 4.5:1 | | |
| `success`, `warning`, `danger` | A state, always with its word | `#0b5f3f` `#7d4300` `#a81528` | `#8cecbe` `#f3c36b` `#ffb0b6` |

What is printed on the form is blue, what somebody wrote is near black. That difference replaces gray secondary text. The ink is the color a person picks on the theme page; `lib/theme/colors.ts` makes it darker or lighter until it is readable on everything text can lie on: the ground where each light is strongest, cards, wells, and the two colored sheets (`surfacesOf`).

Lowest contrast on any of these surfaces (`lib/__tests__/theme-colors.test.ts` checks it for a range of inks). On the colored card and on the dark panel the same tokens have values of their own (`app/living-surface.theme.css`); behind that text is a gradient, so it is measured on the pixels, at least 4.5:1:

| | text | ink | success | warning | danger | control edge |
|---|---|---|---|---|---|---|
| Light | 13.4 | 6.4 | 5.9 | 6.0 | 5.7 | 3.2 |
| Dark | 9.1 | 7.2 | 7.1 | 6.1 | 5.8 | 3.1 |

- A link is underlined, because labels have the same color.
- Color is never the only signal. States have a word, chart series have a pattern.

## Type

**Archivo** (Omnibus-Type, SIL Open Font License 1.1, no reserved name; `app/fonts/LICENSE-archivo.txt`), in two cuts: normal, weights 400 to 700 (29 kB), and narrow, 82 % wide and bold (13 kB, `font-narrow`). It is a jobbing grotesque like the ones on printed forms, it has tabular figures, and the narrow cut keeps `Rp 288.334.710` on one line on a phone. Both are cut from the variable font with fontTools, Latin only; with both axes in one file it is 58 kB, which made the first paint later on a slow phone. Only the narrow cut is preloaded; until the normal one is there, Arial stands in with the same widths. **Geist Mono** (SIL OFL 1.1) is for keys, codes and nothing else.

| Role | Size / line | Weight | Width |
|---|---|---|---|
| Display (landing) | 40 to 76 / 1.0 | 700 | narrow |
| Page title | 28 to 36 / 1.1 | 700 | narrow |
| Figure (the amount of a page) and smaller totals | 36 to 64 / 1.0 | 700 | narrow |
| Section title | 20 / 1.3 | 680 | normal |
| Body, values | 15 / 1.5 | 400, 500, 600 | normal |
| Label, table head, hint | 13 / 1.4 | 500 | normal |

- Text is at most 68 characters wide. Amounts are tabular and aligned right.
- Sentence case. No tracked capitals.
- Form controls are 16 px on phones, so iOS does not zoom.

## Layout

- **Grid**: menu 232 px, then the page with 40 px margins and content up to 1,180 px. Below 1,024 px the menu becomes a floating bar at the top, and a floating bar at the bottom holds the three main pages and the menu. On a phone cards reach almost to the edge of the window, because a table inside a well inside a card would otherwise lose its last column.
- **Spacing**: steps of 4. 8 inside a group, 20 between fields, 28 between cards, so that a shadow is never cut off or covered.
- **Cards carry the structure**, 1 px lines only separate rows.
- **Density**: rows are 44 px, controls 40 to 52 px. A list shows 15 rows on a laptop.
- **Radius**: cards 24 px and up, fields 14 px, buttons round.
- **Elevation**: raised, floating (menus, dialogs, messages) or pressed in. All shadows are tinted with the ink.
- **Alignment**: left. Only the words on a button and the headline of the landing page are centered.

### Templates

Dashboard: one statement, then who to call. See [the scene](#the-scene-of-the-dashboard).

List: title and actions on the ground, then one stacked card with state tabs, search and rows in a well. When invoices are selected, the filters turn into a dark bar with what can be done.

One document, client or report: the amount on the colored card, the rows on a raised card, facts and history in a narrow column.

```
  INV-202610-002  ▢ Overdue             (Take payment) (Send) …
  Nusantara Digital
 ╭ color ───────────────────────────────────╮  ╭ card ───────╮
 │ Balance due                              │  │ Details     │
 │ Rp 3.885.000                             │  │ 52 days late│
 ╰──────────────────────────────────────────╯  ╰─────────────╯
 ╭ card ────────────────────────────────────╮  ┌ well ───────┐
 │ ┌ well ────────────────────────────────┐ │  │ History     │
 │ │ Desain logo     1   3.500.000  3.500…│ │  │ …           │
 │ └──────────────────────────────────────┘ │  └─────────────┘
 │                       Total   3.885.000  │
 ╰──────────────────────────────────────────╯
```

Editor: raised, sunk, raised, and next to the last one the dark panel with the total, which changes while somebody types, and the buttons. A field has its label inside the box.

Settings: raised and sunk sections in turn, in one or two columns.

Shared document: letterhead and document on one card with the amount on the colored one, then the dark panel to pay or answer. When there is nothing to do, that panel is a well.

Pages outside the app (sign-in, not found, receipt check): one card on the ground, and the nota beside it where the window has room.

Landing: the headline with the desk around it, the five steps of an invoice on a tray, the set of three sheets that the visitor fills in and sends, a card for each copy, pink for you and yellow for the books, with its features on glass, and the colored card with the last call.

## Drawings (`components/art`)

What the product is about is on the desk of the person who uses it: a nota, a pen, an envelope, a calendar, a phone, coins, a stamp, a receipt. They are drawn in one style, shapes without outlines, lit from above in the three hues of the page (`--art-*` in `app/globals.css`, with the gradients in `components/art/ArtPaints.tsx`). They are ours, made in code, and follow the theme and the ink a person picked.

| Where | What |
|---|---|
| `objects.tsx` | The eight things: landing page, empty lists, sign-in. |
| `vignettes.tsx` | One small drawing per feature, for the cards of the landing page and for empty lists |
| `icons.tsx` | The icons of the menu: lines in the ink with one part in color |
| `GlossyNota.tsx` | The one object with volume: a nota pad with its copies and a coin, for the dashboard, the end of the landing page, and with small things around it (`Desk.tsx`) beside the sign-in |
| `move.ts` | `move("rotate(14deg)")` gives a part its one small move. It happens while the `moves` around it is hovered or focused, or once when a card comes into view on a touch screen (`PlayInView`) |

A drawing never says something that the words next to it do not say, so it is hidden from screen readers. No figures, claims or names in it.

## The signature: the desk comes together

On the landing page the eight things lie around the headline. While the page is scrolled they move to the step they belong to, write, send, remind, get paid, close, and are one scene when the steps are on screen (`components/site/desk.css`). It is a CSS scroll timeline that only changes transforms. Without scroll timelines, or with less motion, everything lies in its place from the start. On a phone there is no margin to travel along, so the things fade out before they would pass the words and fade in at their step.

In the app the same idea is the tear: when a draft is issued, its sheet is pulled away and the issued document stays. It has the same words in the same place, so nothing moves but the sheet. Any click or key ends it.

## The scene of the dashboard

"Your money, almost in your hands: this much is on its way, and this one invoice needs a push." People see this page first and most often, so it is the only one with a scene ([ADR 023](./adr/023-living-surface-dashboard.md)). `app/app/dashboard/dashboard.css` says where things lie.

What people are owed is the colored card, with the late part in the glass; what to do next is the dark panel, with overdue invoices, else the setup, else a new invoice, and its active tile lit; recent invoices are the stack; what was received and the drafts lie in a well.

| Moment | What moves |
|---|---|
| The dashboard opens, once per session | The cards land in the order they are read, 60 ms apart, 420 ms each |
| Then | The amount counts up while the tubes fill, 800 ms |
| Then | A band of light crosses the colored card, 1.3 s |
| Last | The nota floats in and settles |
| A setup step was finished since | Its check is drawn, and the light glides from it to the next step |
| Somebody points, focuses or presses | The light in the colored card follows the pointer, the lit tile glides to the invoice they mean, the sheets of the stack fan out, the button sinks and sends out a ring |

It takes three seconds, the title and the menu never move, and nothing blocks a click. What needs no script is in CSS, so it starts with the first frame, also without JavaScript. The session cookie `invosmart.dashboard` tells the server that it has played, and which setup steps were done then. If the page was painted more than 400 ms before the script could start, its figures have been read and are not counted again. With less motion every surface stays and nothing moves.

`app/app/dashboard/Scene.tsx` directs; the functions are in `src/motion/living-ui.js`, a plain module on the Web Animations API without dependencies: `countUp`, `fill`, `glide`, `ring`. Each returns a promise, goes to its last state at once with less motion, and can be called twice. Travelling and counting use `cubic-bezier(.65, 0, .35, 1)`, arriving `cubic-bezier(.22, 1, .36, 1)`.

## Motion

Every movement explains a change, confirms an action or guides attention. The tokens are in `lib/motion/tokens.ts`; `tailwind.config.ts` turns them into `duration-*` and `ease-*`, and scripts read the same file. Components have no numbers of their own; the scene of the dashboard has the ones of the motion kit, see below.

| Token | Value | For |
|---|---|---|
| `press` | 140 ms | Press, hover, focus, and everything that closes |
| `small` | 220 ms | Menus, dialogs, messages, icons, a mark that fills |
| `large` | 400 ms | Rows that change places, a number on its way to its page, a check that is drawn, the drawings of the cards |
| `signature` | 800 ms | The tear: two large moves |
| `patience`, `loading` | 140 ms, 1 s | The loading line: how long it waits, and one stroke |
| `ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | Everything |
| `ease-pull` | `cubic-bezier(0.5, 0, 0.9, 0.4)` | Only the second half of the tear: paper that is pulled gets faster |

| What moves | Job | How |
|---|---|---|
| The things on the desk | Shows which step each belongs to | CSS scroll timeline |
| The tear | Confirms that the invoice has left | A copy of the sheet, Web Animations API |
| Rubber stamp, when a payment arrives while the page is open | Confirms the payment, once | Lottie |
| The envelope that falls asleep in an empty invoice list | Says that nothing is going on yet, once, under five seconds | Lottie |
| Filters that become the actions for selected invoices, in the same place | What changed | `.swap`: opacity and transform; both keep their height |
| A message, with a line for the time that is left | How long it stays. It waits for the pointer and the focus, and a click keeps it | CSS animation next to a timer |
| Check of a finished step, a message that something worked | Confirms | Stroke of an SVG |
| One part of a menu icon on hover | Which entry is meant. The rest of the menu stays calm | `.moves`, `.mv` |
| Drawing in a card on hover, focus, or once in view | How the feature works | The same, 400 ms, parts 40 to 70 ms apart |
| Invoice number, from a list to its page | Keeps the place | Position measured before and after, transform. Not on the way back, where the table would cut it off |
| Sorted or filtered rows | What changed. When most are new nothing moves, because there is nothing to follow | The same, per row |
| An amount that changes, a line that is added | What changed | `.came-in`, not for what a page opens with |
| Current tab, current menu entry | Keeps the place | Position measured |
| Dialog, menu | Where it came from | `@starting-style` |
| Page, search or filter loading | Feedback | CSS animation |

- **No entrance animations.** Content is there when the page is. Only the dashboard has a scene, once per session. On every page the light in a colored card follows the pointer.
- **View Transitions are not used.** The installed React (18.3) has no `<ViewTransition>`, and the browser's own would freeze the page from the click until the server has answered. Measuring positions after the new page is there never blocks.
- **Interruptible**: moving things do not catch clicks, and a second change starts from where the first one is.
- **Reduced motion**: nothing moves. Menus, dialogs, messages and what replaces something still fade in, in place; Lottie shows its last frame, which is a complete picture. The words say the same.
- **Hover** only where a pointer can hover. Everything works with the keyboard and with a visible focus.

### Lottie

`node scripts/generate-lottie.mjs` writes the two files in `components/motion/lottie`: shape layers, under 15 kB, no expressions, images, texts or effects (`lib/__tests__/lottie.test.ts` checks it and that they are up to date). Each fill carries the name of its token as a class, so a dark theme can color it; a gradient carries the names of its hues, which the player replaces with those of the page. `components/motion/Lottie.tsx` loads `lottie-web` (its light SVG player, 46 kB) and one file when it is shown, never before; the box has its size from the start.

## Components (`components/ui`)

| Component | Notes |
|---|---|
| `Button`, `ButtonLink`, `FileLink` | `primary` once per view, `secondary`, `ghost`, `danger`. Words, no icon; a button with only an icon needs an `aria-label`. The actions for selected invoices have both |
| `Facts` | Small facts about one thing, side by side instead of joined with dots |
| `Section`, `SectionHeader`, `SectionBody`, `PageHeader` | A raised card with an `h2`; `sunk` makes it a well, for the neighbour of a raised one |
| `AmountCard`, `GlassFacts`, `largeTotal` | The colored card with the amount of a page, and the smaller facts on glass in it. The figure is as large as its card allows, so it never breaks |
| `ListCard`, `ListToolbar`, `StatusTabs`, `Pagination` (`components/lists`) | A list on its stack |
| `Rows` | Things below each other that are no table |
| `TextField`, `SelectField`, `TextAreaField`, `CheckboxField` | A cell with its label inside; hint and error below it, linked to the control |
| `RadioCards`, `ColorField` | One choice out of a few; a color with its code |
| `Table`, `Th`, `Td`, `Tr`, `SortableTh` | Lies in a well of its own; `label` names the scroll area |
| `StatusBadge`, `Badge` | A mark and a word; a word on a small drop of its color |
| `Notice` | About the page or form. `danger` is announced as an alert |
| `Leaves` | Around a dialog that is only on the page while it is open, so that it closes like the others |
| `EmptyState`, `NoResults` | Where the first row will be: a drawing, what will be here, and one action |
| `Steps`, `StepMark` | Something that takes several steps: numbers that become drawn green checks |
| `Toast` | Through `useToast` |
| `Dialog`, `FormDialog`, `ConfirmActionDialog`, `Popover` | Floating cards. Native `<dialog>`: focus stays inside and returns, Escape closes |
| `GlossLink`, `Tube`, `AccentTitle` | The main button with a ring, a share, a headline with one word in Instrument Serif italic (dashboard and landing page only, 15 kB, SIL OFL 1.1) |
| `MoneyTotals` | One line per currency, because currencies are never added |

Messages (`useToast`) confirm something that finished. They take one line, open to show more, and go away after six seconds, which a thin line shows; pointing at one pauses it and a click keeps it. What cannot be undone is asked in a dialog first; one about a problem stays until it is closed, and is shown inside the dialog that caused it, because the page behind a dialog is out of reach. Errors people have to act on are a `Notice` next to the form.

## States

- **Loading**: a line of ink from the click on a link until the next page is there; `loading` marks the button that was pressed. There is no `loading.tsx`: with one, every link on the screen makes the server start that page in advance, and a missing document answers 200. Inside a page, what has not arrived yet is an empty cell (`Skeleton`). It does not pulse.
- **Empty**: every list has two, "nothing yet" with the first action and "nothing matches" for a search.
- **Actions of a form** start at the left edge of their column, main action first, cancel last. In a dialog they are at the end, with cancel first, as in the systems people use every day. The invoice editor starts with "Save draft": Enter in a field presses the first button, and issuing cannot be undone.
- **Error**: `app/app/error.tsx` and `app/error.tsx` offer a retry and a way out and show a reference, never the error itself.
- **Not found**: `app/app/not-found.tsx`, `app/not-found.tsx`, and `app/share/not-found.tsx` for links that expired.
- **Not set up**: when an integration is missing the page says so and the control is not shown.
- **New workspace**: the dashboard shows a setup checklist that follows the data and can be hidden. Its next step is lit and has the main button.

## Charts (`components/charts`)

`ColumnChart` for amounts over time, `LineChart` for a measure over time, `ShareBar` for shares of a total. At most two series: a glossy column and a hatched one. One currency or unit per chart. Columns and points can be read with the arrow keys, and the same numbers are in a table on the page.

## Accessibility

- WCAG 2.2 AA. `test/e2e/specs/a11y` runs axe on every main page in both modes and checks the keyboard paths; add new pages there.
- One focus style: a 2 px outline in the ink, 2 px away. Everything works with the keyboard; "Skip to content" is the first stop.
- Targets are at least 24 × 24 px, buttons and fields 40 px high.
- Visible text is part of the accessible name: "Open Studio Rani", not "Switch".
- Changes without a page load are announced: `role="status"` for progress and results, `role="alert"` for problems.

## Voice

- Say what happens, plainly and shortly. No marketing words, no exclamation marks, no "please" and no "successfully".
- A button names its action: "Save branding", "Send invoice". Not "Submit" or "OK". The message afterwards uses the same verb.
- An error says what is wrong and what to do: "Enter a public address that starts with https://."
- Address people as "you" and "Anda". Indonesian copy says klien, invoice, draf, kuitansi (from us) and struk (from a shop).
- Avoid sentences that depend on a plural: "Members: 3".
- The landing page describes only what the product does: no invented customers, numbers, quotes or prices. Its invoice is marked as an example and calculated by the real code.
- Every text is in `lib/i18n/locales/en.json` and `id.json`; `lib/__tests__/i18n-coverage.test.ts` fails otherwise.
