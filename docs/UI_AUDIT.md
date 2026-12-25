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
| 12 | Lone centered card on an empty page | `components/auth/AuthSheet.tsx`, `app/auth/layout.tsx`, `app/receipts/[id]/verify/page.tsx` | The first screen a client or colleague sees could belong to anyone | Replace: a form on the sheet, aligned like the app |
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
