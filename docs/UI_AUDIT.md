# UI audit, December 2026

What made the interface look like any other product before the rebuild on `design/rebuild-2026-12`, and what was done about it. The direction that replaces it is in [DESIGN.md](./DESIGN.md).

Audited on commit `4677065` with a year of demo data: 83 screens (every route, plus states such as paid, overdue, void, draft, no results and not found) at 390, 768 and 1440 px.

## Baseline

| Check | Result on `4677065` |
|---|---|
| Lint, the three type checks, docs checks | pass |
| Unit tests | 1,182 passed |
| Integration tests, PGlite and PostgreSQL 16 | 509 passed + 1 expected failure, each |
| Browser tests, both workspace modes | 282 passed, each |
| Build | pass, 107 kB shared JavaScript |
| Failing before this work | nothing |
| Console errors | none from the app. Midtrans' script and HTTPS redirects cannot load on the test machine |
| Sideways scrolling | none |

Speed on a slow phone (390 × 844, empty cache, CPU 4× slower, 1.6 Mbit/s, 150 ms latency; median of 3):

| Page | LCP | CLS |
|---|---|---|
| Landing | 1,000 ms | 0.0005 |
| Sign in | 748 ms | 0 |
| Shared invoice | 796 ms | 0.001 |
| Dashboard | 812 ms | 0 |
| Invoices | 864 ms | 0 |
| One invoice | 780 ms | 0.0005 |
| New invoice | 836 ms | 0 |
| Reports | 828 ms | 0.0005 |

After the rebuild, same machine and conditions: every page is as fast or faster, and no page moves while it loads.

| Page | LCP before | LCP after | CLS after |
|---|---|---|---|
| Landing | 1,000 ms | 832 ms | 0.0002 |
| Sign in | 748 ms | 708 ms | 0.0001 |
| Shared invoice | 796 ms | 756 ms | 0 |
| Dashboard | 812 ms | 756 ms | 0.0001 |
| Invoices | 864 ms | 860 ms | 0 |
| One invoice | 780 ms | 744 ms | 0.0002 |
| New invoice | 836 ms | 824 ms | 0 |
| Reports | 828 ms | 792 ms | 0 |

## Findings

| # | Pattern | Where | Why it fails this product | Decision |
|---|---|---|---|---|
| 1 | Near-black background with one indigo accent (`#6366f1`) | `app/globals.css`, `lib/theme/colors.ts` | The default look of generated SaaS. Nothing in it says invoice, Indonesia or paper | Replace: papers and one ink. A color somebody chose stays theirs |
| 2 | Everything is a bordered, rounded card | `components/ui/Card.tsx`; 107 cards in 78 files | A page of equal boxes has no order: a total and a footnote weigh the same | Replace: one sheet per page, sections divided by rules |
| 3 | One radius for every object | 57 uses of `rounded-*` in 40 files | A page, a field and a menu are different things and look the same | Replace: paper has square corners, controls 2 px |
| 4 | Four equal figure tiles on top of the dashboard | `app/app/dashboard/page.tsx`, `components/ui/StatCard.tsx` | "Drafts: 1" is as large as the money that is late. The question is "who owes me, and how late?" | Delete `StatCard`; one statement with its parts to scale |
| 5 | Tinted pill for every state | `components/invoices/StatusBadge.tsx`, `components/ui/Card.tsx`; 39 files | Six pastel pills say six words. How much of an invoice is paid is not visible | Replace: a mark that fills with the share that was paid, and the word |
| 6 | Icon before every navigation entry | `components/layout/navigation.ts` (21 icons) | Nobody tells templates, recurring and reminders apart by icon. It is noise before the word | Delete in the menu; keep the four of the phone's bar |
| 7 | Icon in almost every button | 97 in 55 files | A plus next to "New", a pencil next to "Edit": the word already says it | Delete, except in buttons without a word |
| 8 | Sidebar, top bar and content panel | `components/layout/AppShell.tsx` | The standard dashboard frame, and the top bar costs 56 px on every page for four controls | Replace: a stub and a sheet |
| 9 | Sparkles for AI | `InvoiceComposer`, `AssistantChat`, `InsightSummary`, `ThemeSettingsPanel`, `AddVariant` | Decoration that promises magic; the page says that every draft must be checked | Delete |
| 10 | Arrow behind a link | `app/app/dashboard/page.tsx`, `app/app/insight/page.tsx` | A link does not need to point | Delete |
| 11 | Headline and picture side by side, two buttons, dotted timeline, 2 × 2 and 3 × 3 text grids | `app/(site)/page.tsx` | The order of any product page. Swap the logo and it sells something else | Replace: the page is the set of copies |
| 12 | Lone centered card on an empty page | `components/auth/AuthCard.tsx`, `app/auth/layout.tsx`, `app/receipts/[id]/verify/page.tsx` | The first screen a client or colleague sees could belong to anyone | Replace: a form on the sheet, aligned like the app |
| 13 | Centered icon, title and text when a list is empty | `components/ui/Card.tsx` (`EmptyState`), 34 files | Floats in the middle and says nothing about what will be there | Replace: left aligned, where the first row will be |
| 14 | Facts joined with middle dots | 7 files, among them `InvoiceTimeline`, `DocumentLines` | Reads as one string; on a phone it breaks anywhere | Replace where it joins unlike things; keep in one-line phone rows |
| 15 | Large soft shadows | `Dialog`, `Popover`, `ExampleInvoice` (`shadow-2xl`) | Depth without meaning | Replace: only slips that lie on the sheet have a shadow |
| 16 | Blue and orange chart bars | `components/charts/ColumnChart.tsx` | The palette of a chart library | Replace: solid and hatched in the same ink, as in print |
| 17 | Warning triangle on every late invoice | `app/app/dashboard/page.tsx` | Four equal alarms. The days it is late tell which one to call first | Replace: days late |
| 18 | Plus Jakarta Sans for everything | `app/layout.tsx` | Fine to read, but the most common face of generated pages, and wide: long rupiah amounts wrap | Replace: Archivo, whose width axis fits amounts |
| 19 | Transitions nobody notices, and menus, dialogs and messages that jump | 8 in 6 files | Where something came from, or went, is lost | Replace: the motion system in DESIGN.md |
| 20 | Monospaced text for keys and codes | 11 files | It is code: people compare it character by character | Keep |
| 21 | Glow, glass, gradient, emoji, tracked capitals, words such as "Unlock" or "Seamless" | none found | The last rebuild removed them ([ADR 019](./adr/019-plain-design-system.md)) | Nothing to do |
| 22 | Copy | `lib/i18n/locales/*.json` | Plain and specific already | Keep; change only what the new layout says differently |
| 23 | Native controls, dialogs and focus | `components/ui/*` | Not generic, and accessible | Keep the behavior |

## Outcome

Every finding is resolved. Counted in the code after the rebuild:

| # | What is there now |
|---|---|
| 1 | Four papers and one ink (`lib/theme/colors.ts`). `#6366f1` is only left to recognize accounts that never saved a theme |
| 2, 3 | No `Card`. `Section` is a rule and a title. The only radius is 2 px, on controls; two circles are left, the initial of the person and the count of notifications |
| 4 | `StatCard` is deleted. The dashboard starts with "Who owes you", one amount, and a bar of what is late |
| 5 | `StatusBadge` and `QuoteStateBadge`: a box that fills with the share that was settled, and the word |
| 6, 7, 9, 10, 17 | Files that use icons: 74 before, 18 now. What is left are buttons without a word, the bar of the phone, sort order and search |
| 8 | `AppShell`: a stub with the menu, a perforation, the sheet. No top bar on a desktop |
| 11 | The landing page is one nota as wide as the window, then a band for each copy. The example can be filled in and sent |
| 12, 13 | Forms and empty lists start at the left edge of the sheet, like everything else |
| 14 | `Facts` puts them side by side. Lists of the same thing use commas |
| 15 | `shadow-slip` on dialogs, menus, messages and the sheet that is being torn off; nothing else |
| 16 | `ColumnChart` and `LineChart`: solid and hatched, solid and dashed, in the ink |
| 18 | Archivo in two cuts, normal and narrow |
| 19 | `lib/motion`; every movement and its job is listed in DESIGN.md |
| 20, 21, 23 | Kept as they were |
| 22 | Kept, except the dashboard and the titles of the landing page |

## Second critique

A reviewer who had not seen the work compared the screenshots, the frames of every movement and the code with DESIGN.md. What it found, and what was done:

| Found | Done |
|---|---|
| "Drafts: 1" was larger than the overdue money; four equal figures on AI insights | Overdue is the second largest figure of the dashboard; insights has one large figure |
| Two or three filled buttons on a page | "New invoice" in the stub is an outline |
| The mark meant "settled", but also "unread" and "happened" | Only for what is settled or accepted |
| The landing page was still a headline with a picture beside it | See 11 |
| Actions of forms changed sides | One order, on the left |
| Errors appeared behind the dialog that caused them, out of reach | `context/ToastContext.tsx` shows them inside it |
| The current report was outside the tab row on a phone; Profit was cut off | The row scrolls to it; Profit and Total are the first columns |
| Search and filters showed no loading | The loading line |
| Clients read "Sent" on their own invoice | "To be paid", "Awaiting your answer" |
| Colors other than the default: examples in fields 3.5:1, edges of controls 2.6:1 | The ink is as strong as it has to be, checked for 125 colors in both modes |
| The date of a payment was hidden from screen readers | The stamp is text |
| Focus rings cut off in tables; focus lost after "Mark as sent" | Room for the ring; the focus goes to the content |
| `linear()` in `element.animate` throws in Safari before 17.2, which would have replaced the list with the error page | Only where the browser knows it |
| Movement: the tear covered the bars of a phone, rows crossed when a list was mostly new, dialogs lost their words while closing or vanished, the stamp turned twice as far | Fixed, with tests in `lib/__tests__/motion.test.tsx` and `app/__tests__/dialog-leaves.test.tsx` |

The weakest decoration of each main page is gone: the second table on the landing page, the colored bands beside the sign-in form, the hatching for what is not due, sort arrows on columns that are not sorted, the edges of copies in the editor, the perforation on a paid invoice, and bars next to the same percentage in a report. On the page of a paid invoice the stamp stays and "Paid on" went: it is now the one place with the date.

Not changed: the first order of a list, newest first, is not marked on a column, because it is the order of entry and no column shows it.

## Third critique

Another reviewer who had not seen the work, on the result of the second:

| Found | Done |
|---|---|
| The menu of a tablet stayed modal when the tablet was turned, and nothing could be pressed any more | It closes when the window gets wide |
| The list of clients did not scroll with the arrow keys, and the active one was hard to see | It scrolls, and the active one has an outline |
| "Invoice updated" after issuing, with the mark that means paid | "Invoice issued"; messages have no mark |
| Selecting text in a dialog and letting go beside it closed the dialog | Only a press that began beside it closes it |
| Ticking an invoice pushed the list down | The actions lie on a slip at the bottom of the window |
| On a phone, messages covered the bar, and the bar could cover the focus | Both keep the space of the bar |
| Reminders on a phone did not say which channel and when | Below the client |
| The same error twice was silent; messages went away while being read | Announced again; they wait for the pointer and the focus |
| The number that travels started in the wrong place after scrolling; a tall row hid others while sorting | Measured after the scroll; rows of very different height do not move |
| No loading line when code opens a page; "Duplicate" could be pressed twice | `hooks/useOpenPage.ts`; it is off while it works |
| Three filled buttons on the account page | One |

The browser tests found one more, caused by the space kept for the bar: the menu scrolled to its current entry and took the page along, so a press could land beside its button (6 of 93 on a busy machine). `lib/scroll.ts` scrolls the menu alone (0 of 125).

Kept: in dialogs the actions are at the end with cancel first, as in the systems people use every day. DESIGN.md says so now.
