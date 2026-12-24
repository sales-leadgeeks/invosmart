# InvoSmart Design System

InvoSmart is a work tool: people open it to see what they are owed and to send a document. The interface is calm and dense enough to scan, and every screen is built from the same few parts. Why it looks this way: [ADR 019](./adr/019-plain-design-system.md).

## Principles

1. **Content first.** Amounts, names, dates and states carry the page. No decoration that does not say something.
2. **One way to do a thing.** Use the component in `components/ui`. If it does not fit, change it for everyone.
3. **Works for everybody.** Phone and desktop, dark and light, Indonesian and English, mouse, touch and keyboard, screen readers. WCAG 2.2 AA is the minimum.
4. **Tell the truth.** Show real data, say what is not set up, and never claim success before the server confirmed it.

## Color

Tokens are CSS variables in `app/globals.css` (space-separated RGB channels) and Tailwind colors in `tailwind.config.ts`. Components use the token names only, never palette colors such as `slate-900`.

| Token | Use |
|---|---|
| `bg` | Page background |
| `surface` | Cards, sidebar, form controls |
| `raised` | Menus, toasts, table bars: one step above a card |
| `text`, `muted` | Body text; labels, hints and other secondary text |
| `line` | Borders and dividers |
| `overlay` | Hover and pressed states: `bg-overlay/8`. White in dark mode, dark in light mode |
| `primary-fill`, `on-primary` | The one main action of a view |
| `primary-ink` | Links, the current page, focus outline |
| `primary` | Tints only (`bg-primary/15`), never text |
| `success`, `warning`, `danger`, `info` | Text and icons of a state; `/10` for its background, `/30` for its border |
| `series-1`, `series-2` | Chart marks, in this order; never text |

- **Modes.** Dark is the default; `data-theme="light"` on `<html>` switches the values. Text tokens have at least 4.5:1 contrast on `bg`, `surface` and `raised` in both modes.
- **Brand color.** A person picks a color on the theme page. `lib/theme/colors.ts` derives `primary-fill`, `on-primary` and `primary-ink` from it and moves them until they pass AA, so any color is safe. The theme is kept in a cookie, so the server renders it without a flash, and on the account.
- **Color is never the only signal.** States have a word, charts have a legend and a table.
- **Documents** (PDFs, shared pages, emails) belong to the workspace, not to the person: logo, color and font come from the branding page.

## Type

- Plus Jakarta Sans for everything, Geist Mono for codes and keys. Both are served from `app/fonts`.
- Page title `text-2xl`, card title `text-base`, body and controls `text-sm`, hints and meta `text-xs`. Headings have weight 650.
- Amounts, counts and dates in columns use `tabular-nums` and align right.
- Sentence case everywhere: "New invoice", not "New Invoice". No uppercase labels.
- Form controls are 16 px on phones, so iOS does not zoom.

## Layout

- **App** (`components/layout/AppShell.tsx`): sidebar from `lg` (1024 px); below it a bottom bar with the three main pages and the full menu. The top bar holds the workspace, "New invoice", notifications and the account. `components/layout/navigation.ts` is the only list of destinations.
- **Page**: `PageHeader` (one `h1`, one sentence, the actions), then cards with a gap of 5. Forms and reading text are at most `max-w-3xl`; lists use the full width.
- **Lists**: a card with status tabs, `ListToolbar`, `Table` and `Pagination`. Search, filters, sorting and the page live in the URL.
- **Public pages** (`app/(site)`): the same tokens, text first. They describe only what the product does: no invented customers, numbers, quotes or prices. The invoice on the landing page is marked as an example and calculated by the real code.
- **Phones**: everything works at 375 px without sideways scrolling of the page. Tables drop secondary columns and repeat them under the first one; what is still wider scrolls inside its own box.

## Components (`components/ui`)

| Component | Notes |
|---|---|
| `Button`, `ButtonLink`, `FileLink` | `primary` once per view, `secondary`, `ghost`, `danger`. `loading` keeps the label. An icon-only button needs an `aria-label` |
| `Card`, `CardHeader`, `CardBody`, `PageHeader` | The card title is an `h2` |
| `TextField`, `SelectField`, `TextAreaField`, `CheckboxField` | Label, hint and error are linked to the control |
| `RadioCards`, `ColorField` | One choice out of a few; a color with its code |
| `Table`, `Th`, `Td`, `Tr`, `SortableTh` | `label` names the scroll area |
| `Badge`, `StatusBadge` | A state in one or two words |
| `Notice` | About the page or form. `danger` is announced as an alert |
| `EmptyState` | What will be here, and the action that fills it |
| `Dialog`, `FormDialog`, `ConfirmActionDialog` | Native `<dialog>`: focus stays inside and returns, Escape closes |
| `Popover` | Menus of the top bar |
| `Skeleton` | The place of something that is still loading |
| `StatCard`, `MoneyTotals` | A figure with its name; one line per currency, because currencies are never added |

Toasts (`useToast`) confirm something that finished and go away by themselves; one about a problem stays until it is closed. Errors people have to act on are shown as a `Notice` next to the form.

## States

- **Loading**: `NavigationProgress` shows a bar from the click on a link until the next page is there, `loading` marks the button that was pressed. There is no `loading.tsx`: with one, every link on the screen makes the server start that page in advance, and a missing document answers 200.
- **Empty**: every list has two empty states, "nothing yet" with the first action and "nothing matches" for a search.
- **Error**: `app/app/error.tsx` and `app/error.tsx` offer a retry and a way out and show a reference, never the error itself.
- **Not found**: `app/app/not-found.tsx`, `app/not-found.tsx`, and `app/share/not-found.tsx` for links that expired.
- **Not set up**: when an integration is missing the page says so and the control is not shown.
- **New workspace**: the dashboard shows a setup checklist that follows the data and can be hidden.

## Charts (`components/charts`)

`ColumnChart` for amounts over time, `LineChart` for a measure over time, `ShareBar` for shares of a total. At most two series, colored `series-1` and `series-2`; these are fixed instead of following the brand color, so the two stay apart for people with color blindness and keep 3:1 contrast on the surface. One currency or unit per chart. The columns and points can be read with the arrow keys, and the same numbers are in a table on the page.

## Accessibility

- `test/e2e/specs/a11y` runs axe (WCAG 2.2 A and AA) on every main page in both modes and checks the keyboard paths; add new pages there.
- One focus style for everything: a 2 px outline in `primary-ink`. Never remove it without a replacement that is at least as visible.
- Everything works with the keyboard. "Skip to content" is the first stop.
- Targets are at least 24 × 24 px, buttons and fields 32 to 40 px high.
- Visible text is part of the accessible name: a button "Open" may be named "Open Studio Rani", not "Switch".
- Changes without a page load are announced: `role="status"` for progress and results, `role="alert"` for problems.
- `prefers-reduced-motion` turns animations and transitions off.

## Voice

- Say what happens, plainly and shortly. No marketing words, no exclamation marks, no "please" and no "successfully".
- A button names its action: "Save branding", "Send invoice". Not "Submit" or "OK".
- An error says what is wrong and what to do: "Enter a public address that starts with https://."
- Address people as "you" and "Anda". Indonesian copy says klien, invoice, draf, kuitansi (from us) and struk (from a shop).
- Avoid sentences that depend on a plural: "Members: 3".
- Every text is in `lib/i18n/locales/en.json` and `id.json`; `lib/__tests__/i18n-coverage.test.ts` fails otherwise.
