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

One sheet fills the window. There are no cards. `components/layout/paper.ts` decides which copy a page is.

| Paper | Means | Pages | Light | Dark (the carbon sheet) |
|---|---|---|---|---|
| `original` | What you write, and what others receive | Editors, imports, settings, account, sign-in, landing, shared pages, drafts | `#ffffff` | `#141c36` |
| `copy` | Your copy of what happened | Dashboard, invoices, quotes, schedules, templates, clients, receipts, reminders | `#fbdfe4` | `#331b2b` |
| `books` | For bookkeeping | Reports, insights, expenses | `#fbeeb4` | `#2e2810` |
| `office` | Not your workspace: the whole installation | Platform administration, developer tools | `#d9ead9` | `#142b1f` |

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

Landing: one nota as wide as the window. The headline is on the stub, and behind the perforation is a sheet that the visitor fills in and sends, with its two copies below. Then one band per copy: white for the client, pink for you, yellow for the books.

## The signature: tearing off the original

When a draft is issued, the white sheet tears along the perforation and leaves. The pink copy is already underneath; on the page of a draft it has the same words in the same place, so nothing moves but the paper. It happens once per invoice or quote, takes 860 ms, and any click or key ends it at once. On the landing page the visitor can do it with an example.

Everything else stays quiet.

## Motion

Every movement has one of five jobs: feedback, showing what changed, keeping the place, directing attention once, or the signature. The tokens are in `lib/motion/tokens.ts`; `tailwind.config.ts` turns them into `duration-*` and `ease-*`, and scripts read the same file. No component has numbers of its own.

| Token | Value | For |
|---|---|---|
| `feedback` | 110 ms | Press, hover, focus |
| `leave` | 130 ms | Slips that close |
| `state` | 200 ms | Slips that open, a mark that fills, the paper of the next page |
| `layout` | 320 ms | Rows that change places, a number that travels from the list to its page |
| `signature` | 860 ms | The tear |
| `patience`, `loading` | 150 ms, 1 s | The loading line: how long it waits, and one stroke |
| `ease-settle` | `cubic-bezier(.2, .8, .2, 1)` | Arriving |
| `ease-leave` | `cubic-bezier(.5, 0, .9, .4)` | Leaving |
| `ease-spring` | `linear()` of a spring with little bounce | Rows and marks that settle |

| What moves | Leads, follows, stays | Job | How |
|---|---|---|---|
| Tear | The sheet leads. The state follows when it is gone. Stub and words stay | Signature | A copy of the sheet, Web Animations API |
| Invoice number, from a list to its page | The number | Keeps the place | Position measured before and after, transform. Not on the way back, where the table would cut it off |
| Sorted or filtered rows | Rows that stay move to their new place; new ones are simply there. When most are new nothing moves, because there is nothing to follow | What changed | The same, per row |
| State mark | The fill rises to the share that was paid | What changed | CSS transition |
| "Paid" stamp | Lands once, when the payment arrives while the page is open | Directs attention once | CSS animation |
| Current tab | The rule slides to the new tab | Keeps the place | Position measured |
| Dialog, menu, message | Rises 8 px, or grows from its button | Where it came from | `@starting-style` |
| Page, search or filter loading | A line of ink is drawn at the top | Feedback | CSS animation |
| Paper of the next page | The color changes | What changed | CSS transition of the background |

- **No entrance animations.** Content is there when the page is.
- **View Transitions are not used for navigation.** The page would not react from the click until the server has answered, which can be seconds on a phone. Measuring positions after the new page is there never blocks.
- **Interruptible**: moving things do not catch clicks, and a second change starts from where the first one is.
- **Layout and paint**: only the background color of the sheet is painted. Everything else is transform and opacity.
- **Reduced motion**: the tear, travelling and stamping are instant; menus and dialogs appear without moving. The words say the same.
- **No library.** The Web Animations API and CSS do all of it.

## Components (`components/ui`)

| Component | Notes |
|---|---|
| `Button`, `ButtonLink`, `FileLink` | `primary` once per view, `secondary`, `ghost`, `danger`. The landing page has a second one, on the example that can be sent. Words, no icon; a button with only an icon needs an `aria-label` |
| `Facts` | Small facts about one thing, side by side instead of joined with dots |
| `Section`, `SectionHeader`, `SectionBody`, `PageHeader` | A rule, an `h2`, content. Not a box |
| `TextField`, `SelectField`, `TextAreaField`, `CheckboxField` | A cell with its label inside; hint and error below it, linked to the control |
| `RadioCards`, `ColorField` | One choice out of a few; a color with its code |
| `Table`, `Th`, `Td`, `Tr`, `SortableTh` | `label` names the scroll area; `grid` adds vertical rules for documents |
| `StatusBadge`, `Badge` | A mark and a word; a word in a thin frame |
| `Notice` | About the page or form. `danger` is announced as an alert |
| `Leaves` | Around a dialog that is only on the page while it is open, so that it closes like the others |
| `EmptyState` | Where the first row will be: what will be here, and the action that fills it |
| `Dialog`, `FormDialog`, `ConfirmActionDialog`, `Popover` | Slips. Native `<dialog>`: focus stays inside and returns, Escape closes |
| `Figure`, `MoneyTotals` | The amount of a page; one line per currency, because currencies are never added |

Messages (`useToast`) confirm something that finished and go away by themselves; one about a problem stays until it is closed, and is shown inside the dialog that caused it, because the page behind a dialog is out of reach. Errors people have to act on are a `Notice` next to the form.

## States

- **Loading**: a line of ink from the click on a link until the next page is there; `loading` marks the button that was pressed. There is no `loading.tsx`: with one, every link on the screen makes the server start that page in advance, and a missing document answers 200. Inside a page, what has not arrived yet is an empty cell (`Skeleton`). It does not pulse.
- **Empty**: every list has two, "nothing yet" with the first action and "nothing matches" for a search.
- **Actions of a form** start at the left edge of their column, main action first, cancel last. In a dialog they are at the end, with cancel first, as in the systems people use every day. The invoice editor starts with "Save draft": Enter in a field presses the first button, and issuing cannot be undone.
- **Error**: `app/app/error.tsx` and `app/error.tsx` offer a retry and a way out and show a reference, never the error itself.
- **Not found**: `app/app/not-found.tsx`, `app/not-found.tsx`, and `app/share/not-found.tsx` for links that expired.
- **Not set up**: when an integration is missing the page says so and the control is not shown.
- **New workspace**: the dashboard shows a setup checklist that follows the data and can be hidden.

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
