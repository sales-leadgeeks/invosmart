# InvoSmart design

## The concept: a nota book

InvoSmart is a carbonless nota book, the set of white, pink and yellow sheets that Indonesian shops write their bills on. The paper on screen says which copy you are holding, the original your client gets, your own copy of what you sent, or the one for the books, and everything on it is printed in one ink.

It fits because the audience, freelancers and small businesses in Indonesia, has filled in such a set by hand, and because the set answers the question people have about every invoice: did this leave, and what do I still hold? A draft is the white sheet with its copies underneath. Sending tears it off; the pink copy stays.

Assumptions made, because the brief was blank:

- **Audience and main action**: from `docs/PRD.md` and the landing page. The action is to send an invoice.
- **Feel**: plain, inky, exact.
- **Assets that stay**: the name. There was no logo, only an icon drawn by a script. The color and mode somebody picked on the theme page stay theirs.
- **Who gets which color** is our rule. White, pink and yellow is a common order for these sets; no standard says who keeps which.
- **Out of scope**: the PDFs and emails, which carry the branding of the workspace.

### Directions that were not chosen

1. **Kalender dinding**, the wall calendar of a shop: everything hangs on its due date. Rejected: clients, taxes and settings have no date, and any reminder app could wear it.
2. **Cap dan meterai**, rubber stamps and duty stamps as marks of state. Rejected: it only decorates the end of the story, and imitating a duty stamp is not ours to do. One stamp survived: "Paid", with its date.
3. **Rangkap tiga**, this one. It is the only one in which the material explains the state of the data.

## Paper

One sheet fills the window. There are no cards. The dashboard is the exception: it is not a sheet at all, see [the living surface](#the-dashboard-a-living-surface). `components/layout/paper.ts` decides which copy a page is.

| Paper | Means | Pages | Light | Dark (the carbon sheet) |
|---|---|---|---|---|
| `original` | What you write, and what others receive | Editors, imports, settings, account, sign-in, landing, shared pages, drafts | `#ffffff` | `#141c36` |
| `copy` | Your copy of what happened | Invoices, quotes, schedules, templates, clients, receipts, reminders | `#fbdfe4` | `#331b2b` |
| `books` | For bookkeeping | Reports, insights, expenses | `#fbeeb4` | `#2e2810` |
| `office` | Not your workspace: the whole installation. Neutral, so the interface keeps three main colors: ink, pink, yellow | Platform administration, developer tools | `#eceef3` | `#1d212d` |

- An issued invoice or quote is a `copy`; its draft is an `original`.
- **The stub** is the menu. It stays bound when a sheet is torn off, and a perforation separates it from the sheet. A perforation is used only where something comes off: beside the stub, above the part of a shared document that is paid or answered, and beside the sheet on the landing page.
- **Slips** (menus, dialogs, messages) are white in light mode, whatever the paper, because they lie on top.

## Ink

| Token | Role | Light | Dark |
|---|---|---|---|
| `text` | Written: values, names, headings | `#14182b` | `#f1f3fb` |
| `primary-ink` (also `muted`) | Printed: labels, hints, rules, the current page | `#1b45ae` | `#a8bdf2` |
| `primary-fill`, `on-primary` | The one main action of a view | `#1b45ae`, white | the ink, `#141c36` |
| `line`, `edge`, `example` | The ink, thinner: rules at 34 %; edges of controls from 65 % and examples in empty fields from 75 %, more where a chosen color needs it for 3:1 and 4.5:1 | | |
| `success`, `warning`, `danger` | A state, always with its word | `#0b5f3f` `#7d4300` `#a81528` | `#7fdcae` `#f3c36b` `#ffa3a8` |

What is printed on the form is blue, what somebody wrote is near black. That difference replaces gray secondary text. The ink is the color a person picks on the theme page; `lib/theme/colors.ts` makes it darker or lighter until it is readable on every paper.

Lowest contrast on any of the four papers (`lib/__tests__/theme-colors.test.ts` checks it):

| | text | ink | success | warning | danger | control edge |
|---|---|---|---|---|---|---|
| Light | 14.0 | 6.7 | 6.1 | 6.3 | 6.0 | 3.2 |
| Dark | 13.3 | 7.9 | 8.9 | 9.0 | 7.7 | 4.2 |

- A link is underlined, because labels have the same color.
- Color is never the only signal. States have a word, chart series have a pattern.

## Type

**Archivo** (Omnibus-Type, SIL Open Font License 1.1, no reserved name; `app/fonts/LICENSE-archivo.txt`), in two cuts: normal, weights 400 to 700 (29 kB), and narrow, 82 % wide and bold (13 kB, `font-narrow`). It is a jobbing grotesque like the ones on printed forms, it has tabular figures, and the narrow cut keeps `Rp 288.334.710` on one line on a phone. Both are cut from the variable font with fontTools, Latin only; with both axes in one file it is 58 kB, which made the first paint later on a slow phone. Only the narrow cut is preloaded; until the normal one is there, Arial stands in with the same widths. **Geist Mono** (SIL OFL 1.1) is for keys, codes and nothing else.

| Role | Size / line | Weight | Width |
|---|---|---|---|
| Display (landing) | 40 to 76 / 1.0 | 700 | narrow |
| Page title | 28 to 36 / 1.1 | 700 | narrow |
| Figure (the amount of a page) and smaller totals | 36 to 64 / 1.0 | 700 | narrow |
| Section title | 18 / 1.3 | 680 | normal |
| Body, values | 15 / 1.5 | 400, 500, 600 | normal |
| Label, table head, hint | 13 / 1.4 | 500 | normal |

- Text is at most 68 characters wide. Amounts are tabular and aligned right.
- Sentence case. No tracked capitals.
- Form controls are 16 px on phones, so iOS does not zoom.

## Layout

- **Grid**: stub 232 px, then the sheet with 40 px margins and content up to 1,180 px. Below 1,024 px the stub becomes a bar at the top, and a bar at the bottom holds the three main pages and the menu.
- **Spacing**: steps of 4. 8 inside a group, 20 between fields and rows of a section, 48 between sections.
- **Rules carry the structure**: 2 px of ink above a section, 1 px between rows. A priced document has vertical rules too, like the form it is.
- **Density**: rows are 44 px, controls 40 to 52 px. A list shows 15 rows on a laptop.
- **Radius**: paper 0, controls and buttons 2 px, radio buttons round.
- **Elevation**: only slips have a shadow, one, tinted with the ink.
- **Alignment**: left. Nothing is centered except the word on a button.

### Templates

Dashboard, `copy`. One statement, then who to call.

```
┌ stub ──────┆─ sheet ───────────────────────────────────────────┐
│ Studio Rani┆  Still to come in                Received in Dec   │
│ [New inv.] ┆  Rp 310.339.960  $360.00         Rp 7.215.000     │
│            ┆  ▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░░                       │
│ Dashboard  ┆  Late 20.007.250   Not due yet 290.332.710        │
│ Invoices   ┆ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ │
│ Quotes     ┆  Late                              days     open  │
│ …          ┆  Nusantara Digital  INV-202610-002   52  3.885.000│
│            ┆ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ │
│            ┆  Latest invoices                                  │
└────────────┆───────────────────────────────────────────────────┘
```

List: title and actions, state tabs, search, ruled rows. No frame.

One invoice: `copy` once issued, `original` while it is a draft.

```
┆  INV-202610-002  ▢ Overdue            [Take payment] Send … ┆
┆  Nusantara Digital                                          ┆
┆  Rp 3.885.000                                     ━━━━━━━━━ ┆
┆  ┌──────────────────┬─────┬───────────┬──────────┐ Details  ┆
┆  │ Description      │ Qty │ Price     │ Amount   │ 52 days  ┆
┆  ├──────────────────┼─────┼───────────┼──────────┤ late     ┆
┆  │ Desain logo      │ 1   │ 3.500.000 │3.500.000 │ ━━━━━━━━━ ┆
┆  └──────────────────┴─────┴───────────┴──────────┘ History  ┆
┆                                 Total  3.885.000            ┆
```

Form, `original`: each field is a cell of a printed form, with its label inside the box.

```
┆ ┌ Client ─────────────┐┌ Currency ┐┌ Issue date ┐┌ Due date ┐
┆ │ Kopi Tiga           ││ IDR     ▾││ 25/12/2026 ││          │
┆ └─────────────────────┘└──────────┘└────────────┘└──────────┘
```

Shared invoice, `original`: the document, a perforation, then the part to pay.

Landing: the headline with the desk around it, the five steps of an invoice, then one nota as wide as the window that the visitor fills in and tears off, and a band of cards for each copy: pink for you, yellow for the books.

## Drawings (`components/art`)

What the product is about is on the desk of the person who uses it: a nota, a pen, an envelope, a calendar, a phone, coins, a stamp, a receipt. They are drawn in one style, flat shapes without outlines, in the ink, pink and yellow, each with one shade (`--art-*` in `app/globals.css`). They are ours, made in code, and follow the theme and the ink a person picked.

| Where | What |
|---|---|
| `objects.tsx` | The eight things: landing page, empty lists, sign-in. |
| `vignettes.tsx` | One small drawing per feature, for the cards of the landing page and for empty lists |
| `icons.tsx` | The icons of the menu: lines in the ink with one part in color |
| `GlossyNota.tsx` | The one object with volume: a nota pad with its copies and a coin, for the dashboard. Its colors are the hues of the living surface |
| `move.ts` | `move("rotate(14deg)")` gives a part its one small move. It happens while the `moves` around it is hovered or focused, or once when a card comes into view on a touch screen (`PlayInView`) |

A drawing never says something that the words next to it do not say, so it is hidden from screen readers. No figures, claims or names in it.

## The signature: the desk comes together

On the landing page the eight things lie around the headline. While the page is scrolled they move to the step they belong to, write, send, remind, get paid, close, and are one scene when the steps are on screen (`components/site/desk.css`). It is a CSS scroll timeline that only changes transforms. Without scroll timelines, or with less motion, everything lies in its place from the start. On a phone there is no margin to travel along, so the things fade out before they would pass the words and fade in at their step.

In the app the same idea is the tear: when a draft is issued, the white sheet leaves along the perforation and the pink copy stays. On the page of a draft it has the same words in the same place, so nothing moves but the paper. Any click or key ends it.

## The dashboard: a living surface

"Your money, almost in your hands: this much is on its way, and this one invoice needs a push." People see this page first and most often, so it is the one that is rich: colored light, glass and gloss in place of flat paper ([ADR 023](./adr/023-living-surface-dashboard.md)).

`app/living-surface.css` has the materials and stays word for word as it is; only its variables change. `app/living-surface.theme.css` adds what the product needs: text colors inside a material, quiet pills, the dark theme. `app/app/dashboard/dashboard.css` says where things lie.

| Part | Material |
|---|---|
| The page, with the frame around it | `.ls-ground`: light in the corners, a faint grid |
| What you are owed: the one colored card, clearly the largest | `.ls-color` |
| How much of it is late, nested inside | `.ls-glass` with two `.ls-tube`s; the late one is red |
| What to do next: overdue invoices, else the setup, else a new invoice | `.ls-night`, the only one; the active tile `.is-lit`, progress in a `.ls-dial`, the main button `.ls-btn` |
| Recent invoices, a collection | `.ls-card .ls-stack`, the table calm in a `.ls-well` |
| Received, drafts | `.ls-well` with `.ls-icon` tiles |
| Workspace, "New invoice", "View all", the menu entry of the page | `.ls-card` pills |
| One word of the headline | `.ls-ink` in Instrument Serif italic (SIL OFL 1.1, `app/fonts/LICENSE-instrument-serif.txt`, 15 kB, only on this page) |

- **Three neighbouring hues** around the ink a person picked on the theme page: blue, green, red or violet (`surfaceSet` in `lib/theme/colors.ts`). Dark text can be read on each of them.
- **Dark**: near-black with the same lights, raised cards become night glass, the colored card stays.
- **Text is measured on the pixels behind it**, not on a token, because behind it is a gradient. At least 4.5:1.
- Neighbouring cards never have the same material. Tables and forms stay calm. No `backdrop-filter`.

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
| `small` | 220 ms | Menus, dialogs, messages, icons, a mark that fills, the paper of the next page |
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
| The nota that falls asleep in an empty invoice list | Says that nothing is going on yet, once, under five seconds | Lottie |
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

- **No entrance animations.** Content is there when the page is. Only the dashboard has a scene, once per session.
- **View Transitions are not used.** The installed React (18.3) has no `<ViewTransition>`, and the browser's own would freeze the page from the click until the server has answered. Measuring positions after the new page is there never blocks.
- **Interruptible**: moving things do not catch clicks, and a second change starts from where the first one is.
- **Reduced motion**: nothing moves. Menus, dialogs, messages and what replaces something still fade in, in place; Lottie shows its last frame, which is a complete picture. The words say the same.
- **Hover** only where a pointer can hover. Everything works with the keyboard and with a visible focus.

### Lottie

`node scripts/generate-lottie.mjs` writes the three files in `components/motion/lottie`: shape layers, under 15 kB, no expressions, images, texts or effects (`lib/__tests__/lottie.test.ts` checks it and that they are up to date). Each fill carries the name of its token as a class, so a dark theme can color it; a gradient carries the names of its hues, which the player replaces with those of the page. `components/motion/Lottie.tsx` loads `lottie-web` (its light SVG player, 46 kB) and one file when it is shown, never before; the box has its size from the start.

## Components (`components/ui`)

| Component | Notes |
|---|---|
| `Button`, `ButtonLink`, `FileLink` | `primary` once per view, `secondary`, `ghost`, `danger`. Words, no icon; a button with only an icon needs an `aria-label`. The actions for selected invoices have both |
| `Facts` | Small facts about one thing, side by side instead of joined with dots |
| `Section`, `SectionHeader`, `SectionBody`, `PageHeader` | A rule, an `h2`, content. Not a box |
| `TextField`, `SelectField`, `TextAreaField`, `CheckboxField` | A cell with its label inside; hint and error below it, linked to the control |
| `RadioCards`, `ColorField` | One choice out of a few; a color with its code |
| `Table`, `Th`, `Td`, `Tr`, `SortableTh` | `label` names the scroll area; `grid` adds vertical rules for documents |
| `StatusBadge`, `Badge` | A mark and a word; a word in a thin frame |
| `Notice` | About the page or form. `danger` is announced as an alert |
| `Leaves` | Around a dialog that is only on the page while it is open, so that it closes like the others |
| `EmptyState`, `NoResults` | Where the first row will be: a drawing, what will be here, and one action |
| `Steps`, `StepMark` | Something that takes several steps: numbers that become drawn green checks |
| `Toast` | Through `useToast` |
| `Dialog`, `FormDialog`, `ConfirmActionDialog`, `Popover` | Slips. Native `<dialog>`: focus stays inside and returns, Escape closes |
| `GlossLink`, `Tube` | The main button and a share, on a living surface |
| `Figure`, `MoneyTotals` | The amount of a page; one line per currency, because currencies are never added |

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

`ColumnChart` for amounts over time, `LineChart` for a measure over time, `ShareBar` for shares of a total. At most two series: solid ink and hatched ink. One currency or unit per chart. Columns and points can be read with the arrow keys, and the same numbers are in a table on the page.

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
