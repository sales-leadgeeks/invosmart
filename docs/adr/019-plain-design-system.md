# 19. Plain Design System on Semantic Tokens

## Status
Superseded by [020](020-nota-book-design.md) (2026-12-25). Accepted 2026-12-24, superseding [008](008-glassmorphism-design-system.md).

## Context
The glassmorphism look put translucent, blurred panels, gradients and glows on every screen. Text on such surfaces has a different background everywhere, so contrast could not be checked once and trusted; blur is expensive on the phones many customers use; and each page rebuilt the look with its own classes, so no two pages matched. People open InvoSmart to find an amount or send a document, and decoration was in the way.

## Decision
- **Solid surfaces.** Three layers (`bg`, `surface`, `raised`) and one line color. No blur, gradients or glows. Shadows only on things that float: menus, dialogs, toasts.
- **Semantic tokens.** Components use `text-muted`, `border-line`, `bg-surface` and so on, never palette colors. Each token has a value per mode in `app/globals.css`, chosen for WCAG AA contrast on every surface it is used on.
- **One brand color per person.** They pick it on the theme page. `lib/theme/colors.ts` derives a fill and a text color from it that keep AA contrast whatever the choice. The former accent color is gone: nothing used it.
- **Own components, native elements.** `components/ui` is built on `<dialog>`, `<select>`, `<input type="date">` and links. Charts are drawn in HTML. No UI library.
- **Checked by machines.** axe runs on every main page in both modes, and the i18n test rejects text that is not translated.

## Consequences
### Positive
* Contrast, focus and keyboard behavior are decided once and tested.
* A new page is mostly composition; it looks right without design work.
* Less CSS and JavaScript for the customer's phone.

### Negative / Trade-offs
* The interface is less distinctive. The brand shows in the person's color and in the documents, which have their own branding.
* Native controls look slightly different per browser.
* `User.themeAccent`, `brandingSyncWithTheme` and the branding columns on `User` are no longer written; a later contract migration can drop them once no older release needs them.
