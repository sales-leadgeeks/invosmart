# InvoSmart Roadmap & TODOs

> This is the **single status tracker** for phases and features. Other docs (AGENTS.md, archived plans) link here instead of keeping their own checklists.

**Current Version:** v1.2.1-dev (August 2026)

This document outlines the strategic roadmap and upcoming features for InvoSmart. It is divided into three main phases: Near-term, Mid-term, and Long-term.

## Production push (started 2026-12-24)

Work list for taking InvoSmart to production readiness, in execution order. Status is one of `todo`, `in progress`, `done` or `blocked`. An item counts as `done` when it passes against the local provider stubs; confirmations that need real credentials are in the go-live checklist in [DEPLOYMENT.md](./DEPLOYMENT.md).

Baseline on `main` (97f7ce5), Node 24.24: lint, typecheck, typecheck:e2e and all doc checks pass; 1037 unit tests pass (1 skipped); 53 integration tests pass; 242 e2e tests pass (enforce). `prisma migrate deploy` on an empty database fails; `npm audit --omit=dev` fails.

### A. Release blockers

| # | Item | Status | Notes |
|---|---|---|---|
| 1 | Migrations apply to an empty database without drift; replay check blocks PRs; e2e uses `migrate` | `done` | Two ordering faults repaired by inserted, guarded migrations; no historical file edited. Reconciliation steps: [DATABASE.md §3.4.1](./DATABASE.md#341-reconciling-an-existing-database). Client emails are now unique per workspace only |
| 2 | Vulnerable dependencies cleared; audit step in CI | `done` | `npm audit --omit=dev`: 56 findings to 0. Next 15.5.31, Zod 4, Sentry 11, Vitest 5; the OpenAI SDK, react-email and critters are replaced by in-repo code or removed. See [SECURITY.md](../SECURITY.md#dependencies) |
| 3 | PDFs use the invoice currency | `done` | All documents are rendered in the invoice currency by one PDF writer (`lib/pdf`) |
| 4 | Totals are grouped by currency, never mixed | `done` | Every total is a list with one amount per currency; e2e and integration tests with mixed currencies |
| 5 | Amounts hold cents (minor units), with a value-preserving migration | `done` | Integer minor units in `BIGINT` columns, expand step with sync triggers for the previous release ([ADR 017](./adr/017-money-in-minor-units.md)). `/api/v1` keeps major units |
| 6 | Atomic per-workspace invoice numbering | `done` | `NumberSequence`, incremented in the inserting transaction; concurrency test |
| 7 | Workspace scope on the insight page; audit of every business query | `done` | Every business query checked in an independent review; the one cross-workspace write (optimizer schedule) and 14 other findings are fixed with tests |
| 8 | Landing page describes only what works | `done` | Bilingual landing page without invented claims; the example invoice is priced by the real calculation |
| 9 | Workspace tax settings (name, rates, inclusive/exclusive), PPN default | `done` | Several rates per workspace, inclusive or exclusive. New workspaces start with PPN 11%; existing ones keep the 10% "Tax" they were charging. Rates need the owner's confirmation |

### B. Security and accounts

| # | Item | Status | Notes |
|---|---|---|---|
| 10 | Email verification, password reset and change, sign-out everywhere | `done` | Emailed links are single-use, hashed and expire; password change, reset and sign-out-everywhere end sessions at the next request; answers do not reveal accounts; new passwords need 10 characters |
| 11 | TOTP two-factor authentication, recovery codes, login throttling | `done` | TOTP with recovery codes and encrypted secrets; sign-in attempts limited per account, browser and address |
| 12 | Data export, account deletion, workspace ownership transfer | `done` | Workspace export (`.xlsx`) and account export (JSON); the owner hands over or closes a workspace; deleting an account erases the person. Financial records of closed workspaces stay locked for 10 years, then the retention job erases them |
| 13 | Shared rate limiting through Redis when configured | `done` | One Redis client; limits per user on session routes and per address on public ones; memory per process without Redis |
| 14 | Nonce-based script CSP and HSTS | `done` | Nonce with `strict-dynamic` for scripts, HSTS, Permissions-Policy, COOP; the offline page names its script by hash |
| 15 | Privacy policy and terms pages (drafts for legal review) | `done` | `/privacy` and `/terms` in both languages, marked as drafts. Company details and open legal points are highlighted; see the go-live checklist |

### C. Core invoicing

| # | Item | Status | Notes |
|---|---|---|---|
| 16 | Server-side pagination, search, sorting, filters and bulk actions | `done` | `lib/lists.ts` and `components/lists`; bulk issue, mark as paid, void and delete |
| 17 | Invoice lifecycle: discounts, per-line tax, partial payments, void, duplicate, credit notes, timeline | `done` | Payments and credit notes are the record; paid, credited and status follow from them |
| 18 | Recurring invoices | `done` | Cron `/api/cron/recurring-invoices`; catches up after downtime |
| 19 | Quotes with client acceptance and one-time conversion | `done` | The client answers the revision they were shown; one invoice per quote |
| 20 | Client portal through signed links | `done` | One replaceable link per client: invoices, balance, open quotes, payment, receipts, statement PDF |
| 21 | Expenses linked to the receipt scanner, profit reporting | `done` | Expenses with categories and export; the receipt scanner fills an expense or an invoice draft; profit report |
| 22 | Reports: aging, revenue by client, tax summary, cash-flow forecast | `done` | Receivables by age, revenue by client, tax, cash flow with recurring schedules, profit; one currency each, `.xlsx` and `.csv` |
| 23 | Real `.xlsx` export and CSV import | `done` | Real `.xlsx` files from an in-repo writer; CSV import for clients and invoices with column mapping, dry run, row problems and duplicate detection |

### D. Platform and AI

| # | Item | Status | Notes |
|---|---|---|---|
| 24 | In-app notification center | `done` | Bell, page and preferences per category; polling every 30 seconds, which also refreshes the open page |
| 25 | Reminder operations: health, retry, catch-up, bounce feedback | `done` | Overview with reasons and "Send again", 7-day catch-up, bounces and complaints from the provider, failures notify the team. Reminders go out at 09:00 local time |
| 26 | Outbound webhooks | `done` | Standard Webhooks signatures, transactional outbox, 9 attempts, delivery log, secret rotation, public addresses only |
| 27 | `/api/v1` for payments, templates, quotes, recurring schedules and reminders | `done` | Seven resources with a read and a write scope each; a test compares the OpenAPI document with the routes |
| 28 | WhatsApp reminder channel | `done` | Off unless configured. Formats checked against Meta's Node SDK; a real account is needed to confirm (go-live checklist) |
| 29 | AI assistant for the active workspace | `done` | Eight read-only tools inside the workspace of the session; four kinds of change as proposals that run once after confirmation; daily limit; tested against a scripted model. Real answers need a provider key |
| 30 | AI agents: no financial side effects, audited, reversible, restart-safe | `done` | The agents have a database client that knows only their own tables; every automated action is stored with its previous state, audited and reversible; state and lease are in the database; every switch is off until it is set ([governance.md](./ai/governance.md), ADR 018) |

### E. Experience

| # | Item | Status | Notes |
|---|---|---|---|
| 31 | Full Indonesian and English coverage with a missing-key check | `done` | Every text in both languages; a unit test fails on missing keys, placeholders that differ and hard-coded text |
| 32 | Onboarding and empty, loading, error and not-found states | `done` | Setup checklist on the dashboard; empty, error and not-found states; a progress bar instead of `loading.tsx`, which froze navigation and turned 404s into 200s |
| 33 | WCAG 2.2 AA with axe on every main page in both themes | `done` | axe finds nothing on 49 app and 14 public pages, nor in menus, dialogs and form errors: dark at 1280 px and light at 375 px |
| 34 | Consistent, polished interface on mobile and desktop | `done` | Settings, team and workspace pages rebuilt; tables fit 375 px; rebuilt again as a nota book: [DESIGN.md](./DESIGN.md), [UI_AUDIT.md](./UI_AUDIT.md), ADR 020; then given depth and light on every page, ADR 024 |
| 35 | PWA icons, offline page and update prompt | `done` | PNG icons, manifest, offline page and update prompt; only the offline page is ever cached |
| 36 | SEO for public pages; private and signed pages not indexed | `done` | `noindex` unless a page opts in; sitemap, robots, structured data and preview images for the public pages |

### F. Operations

| # | Item | Status | Notes |
|---|---|---|---|
| 37 | Structured logs, liveness and readiness, server events from cron | `done` | JSON logs with request ids and redaction, `/api/health/live` and `/ready`, server events that work from cron jobs |
| 38 | Performance and Lighthouse targets, self-hosted fonts | `done` | 92 to 100 on a simulated phone with 5,000 invoices and an empty cache, 100 on a desktop; numbers in [ARCHITECTURE.md](./ARCHITECTURE.md#6-cross-cutting-concerns) |
| 39 | Coverage thresholds | `done` | 89% of all lines, at least 95% for money, numbering, invoices, payments and authorization; `npm run test:coverage` enforces 80 and 95 in CI. Every page is rendered, and its forms used, against the real database |
| 40 | Demo seed, one-command setup, go-live checklist | `done` | `npm run local` starts everything after `npm install`; `npm run db:seed` makes a demo workspace through the app's services; checklist in [DEPLOYMENT.md](./DEPLOYMENT.md#go-live-checklist) |

---

## Execution Update (2026-08-13)

The latest execution pass is focused on release readiness around the Phase 2 foundation. Statuses distinguish an available implementation from provider/device validation that is still outstanding: `✅ Done` means the feature implementation is present, while `🚧 Hardening` means the implementation exists but its production validation is not complete.

- **Release-gate stabilization — 🚧 In Progress:** flat ESLint ignores now replace the removed `.eslintignore`, production-source lint errors are fixed, `npm run typecheck` is a CI gate, and the Playwright suite is restricted to browser specs. The local Node 24-compatible verification pass now has lint, TypeScript, Vitest, and `next build` passing; CI Node 24, provider sandboxes, and browser/device evidence remain required.
- **Currency hardening — 🚧 In Progress:** `formatCurrency()` now normalizes currency codes, defaults to IDR, preserves nominal invoice units, and applies zero-decimal rules for IDR/JPY with targeted unit coverage. Payment-attempt amount/currency reconciliation is now enforced at both gateway webhook boundaries; live sandbox certification remains.
- **PWA/mobile hardening — 🚧 In Progress:** service-worker cache versioning and cleanup are in place, API/navigation/cross-origin requests are excluded from caching, and light/dark viewport metadata is explicit. Device and critical-flow E2E validation remain.
- **Client module cleanup — ✅ Done:** client list/detail contracts use stable `invoiceCount`/`revenue` and `totalRevenue`/`unpaidRevenue` fields, scoped email checks use Prisma-supported queries, and the client form safely handles absent initial data.
- **Payment lifecycle hardening — 🚧 Sandbox validation:** Midtrans-first and Stripe-secondary checkout attempts now have stable IDs, idempotency keys, signed event validation, replay/out-of-order protection, expiry/failure/refund transitions, and a user-scoped attempt-status endpoint. Production database migration and provider sandbox certification remain.
- **Invoice email hardening — 🚧 Sandbox validation:** Resend delivery states, bounded retries, provider event deduplication, signed webhook handling, audit events, and a signed payment link are implemented. Real provider webhook verification and bounce/complaint testing remain.
- **Scheduled operations — ✅ Implemented:** uptime cron authentication fails closed in production, query-string secrets are rejected, and `vercel.json` schedules the health sweep every five minutes.
- **Reminder delivery dispatcher — 🚧 Implemented; provider certification pending:** reminder occurrences now materialize per-channel delivery rows with atomic claims, paid-invoice suppression, bounded retries, Resend idempotency, encrypted Slack delivery, audit/telemetry events, and a five-minute dispatcher cron. Staging provider delivery evidence remains required.
- **Automated releases — ✅ Re-enabled (2026-10-16):** semantic-release runs in a dedicated `release` job on pushes to `main`; a published `vX.Y.Z` chains `deploy` (with `prisma migrate deploy`) and `post-deploy-tests` in the same run. Tags start at the `v1.2.0` seed tag; tag pushes no longer deploy. See [DEPLOYMENT.md](./DEPLOYMENT.md#versioning-and-tags).
- **Customer API platform — 🚧 v1.3/v1.4 implementation in progress:** workspace-scoped API keys, digest-only secret storage, scoped invoice/client resources under `/api/v1`, cursor pagination, idempotency keys, rate-limit headers, audit events, and an OpenAPI 3 contract are implemented. Staging tenancy enforcement, distributed retry validation, and external integration evidence remain required.

---

## Completed Features (v1.0.1)

- ✅ Full invoice CRUD with auto-numbering
- ✅ AI Invoice Composer (GPT-4o-mini/Gemini)
- ✅ PDF export with custom branding (pdf-lib)
- ✅ Receipt management with AI scanning
- ✅ Dashboard with revenue analytics
- ✅ NextAuth authentication (credentials + Google OAuth)
- ✅ Dark/light theme with glassmorphism UI
- ✅ AI Optimizer Agent with PostHog/Sentry metrics
- ✅ AI Learning Agent with composite impact evaluation
- ✅ AI Governance Agent with trust scoring and policy enforcement
- ✅ AI Insight Agent with cross-metric correlation
- ✅ AI Recovery Agent with auto-rollback
- ✅ AI Federation Agent with FDP protocol
- ✅ MAP Protocol with Redis Streams orchestration
- ✅ Autonomous loop with adaptive scaling
- ✅ Content A/B testing engine (local + global optimizer)
- ✅ Semi-autonomous auto-publish with approval gates
- ✅ Admin panel (experiments, auto-actions, manual revert)
- ✅ 7 DevTools pages (agents, audit, autonomy, federation, learning, tuning, perf)
- ✅ Sentry + PostHog observability stack
- ✅ Core Web Vitals (RUM) monitoring
- ✅ CI/CD pipeline (GitHub Actions → Semantic Release → Vercel)
- ✅ Vitest unit tests + Playwright E2E
- ✅ Rate limiting and security headers
- ✅ Two-tier caching (Redis + in-memory)

### Phase 1 Additions (v1.1.0)
- ✅ Contextual bandit model in the content optimizer (removed again: ADR 018)
- ✅ Discord/Slack real-time webhook alerts for AI auto-actions
- ✅ Federation bus RSA-2048/AES-256-GCM asymmetric encryption
- ✅ PostgreSQL migration workflow (`prisma migrate dev`)
- ✅ CSRF protection (Double Submit Cookie) + Content-Security-Policy
- ✅ Comprehensive audit logging (invoices, auth, AI actions) with admin UI
- ✅ 312 Vitest tests (↑30 from v1.0.1)

### Phase 2 Additions (v1.2.0)
- ✅ Recurring invoice templates — save, manage, and instantiate invoice templates per-user
- ✅ CSV / Excel export — download invoice lists as `.csv` or Excel 2003 XML Spreadsheet (`.xml`) files
- ✅ i18n framework — English (`en`) + Indonesian (`id`) with per-user locale persistence
- ✅ Bayesian A/B statistics — posterior probability, expected loss, credible intervals for experiments
- ✅ Feature flags system — runtime per-tenant/user toggles with admin UI and typed helper
- ✅ Uptime monitoring — endpoint health checks with admin dashboard and webhook alerts
- ✅ 408+ Vitest tests (↑96 from v1.1.0)

---

## Project Timeline Overview

```mermaid
gantt
    title InvoSmart Development Roadmap
    dateFormat  YYYY-MM-DD
    axisFormat  %Y-%m

    section Phase 1: Near-term
    PostgreSQL Migration        :a1, 2026-08-15, 15d
    DB Migrations Setup         :a2, after a1, 7d
    Security Hardening (CSRF/CSP):a3, after a1, 14d
    Contextual Bandit Migration :a4, 2026-09-01, 14d
    Webhook Integrations        :a5, 2026-09-15, 7d
    Federation Bus Encryption   :a6, 2026-09-20, 10d
    Mobile PWA                  :a7, 2026-09-10, 30d

    section Phase 2: Mid-term
    Payment Gateway (Stripe)    :b1, 2026-10-15, 21d
    Client Management Module    :b2, 2026-10-15, 14d
    Multi-currency Support      :b3, 2026-11-05, 14d
    Invoice Email Delivery      :b4, 2026-11-15, 10d
    i18n Implementation         :b5, 2026-11-20, 20d
    Bayesian A/B Stats          :b6, 2026-12-01, 14d

    section Phase 3: Long-term
    Team Workspaces / RBAC      :c1, 2027-01-15, 45d
    Multi-tenant Support        :c2, 2027-01-15, 45d
    Real-time WebSockets        :c3, 2027-02-15, 25d
    GraphQL API                 :c4, 2027-03-01, 30d
```

---

## Phase 1: Near-term (Infrastructure & Core Upgrades)

*Focus on addressing technical debt, improving security, and upgrading AI infrastructure.*

| Task | Category | Priority | Effort | Status |
| :--- | :------- | :------- | :----- | :----- |
| Migrate database provider from SQLite dev to consistent PostgreSQL | Infra | P0 | M | ✅ Done |
| Add database migrations (replace `db push`) | Infra | P0 | M | ✅ Done |
| Implement CSRF protection and strict Content-Security-Policy | Security | P0 | M | ✅ Done |
| Migrate from template-based bandit to contextual bandit model in `content-local-optimizer.ts` | AI | P1 | M | ✅ Done |
| Implement asymmetric encryption for Federation bus payloads (`lib/federation/bus.ts`) | Security | P1 | M | ✅ Done |
| Discord/Slack webhook integration for `ai_auto_actions` real-time alerts | Integrations | P1 | S | ✅ Done |
| Implement comprehensive audit logging for all user actions | Security | P1 | S | ✅ Done |
| Mobile responsive app enhancements / PWA setup | UX/UI | P1 | L | 🚧 Hardening |
| Release-gate compatibility and verification pass | Testing | P0 | S | 🚧 In Progress |
| Increase E2E test coverage for all critical user flows | Testing | P2 | L | 🚧 In Progress |
| Refactor the 12 effects suppressed for `react-hooks/set-state-in-effect` (eslint-plugin-react-hooks 7.1, Node 24 upgrade) | Tech debt | P3 | S | 📅 Planned |

---

## Phase 2: Mid-term (Features & Ecosystem Expansion)

*Focus on user-facing features, integrations, and business value.*

| Task | Category | Priority | Effort | Status |
| :--- | :------- | :------- | :----- | :----- |
| Payment gateway integration (Stripe/Midtrans) | Features | P1 | L | 🚧 Sandbox validation |
| Multi-currency support | Features | P1 | M | 🚧 Hardening |
| Add client/customer management module | Features | P1 | M | ✅ Done |
| Implement invoice email delivery | Features | P1 | M | 🚧 Sandbox validation |
| Slack workspace notifications / WhatsApp | Integrations | P2 | M | 🚧 Slack foundation; WhatsApp deferred |
| Implement recurring invoice templates | Features | P2 | S | ✅ Done |
| Add proper i18n framework (replace hardcoded locales) | UX/UI | P2 | M | ✅ Done |
| Add export/import functionality (CSV, Excel) | Features | P2 | S | ✅ Done |
| Implement ISR/SSG for static pages | Performance | P2 | M | 📅 Planned |
| Add A/B test statistical significance calculator (Bayesian methods) | AI | P2 | M | ✅ Done |
| Implement feature flags system | Infra | P2 | M | ✅ Done |
| Add uptime monitoring and alerting | Ops | P2 | S | ✅ Done |

---

## Next Execution

- **v1.2.1 release certification:** apply the additive payment-attempt/event migration to staging PostgreSQL; run signed Midtrans and Stripe sandbox lifecycle scenarios; verify Resend delivery webhooks; and attach Node 24/Chromium plus mobile/PWA evidence before marking the remaining hardening items done.
- **v1.3 enterprise foundation + API beta:** rehearse the implemented personal workspaces, organization-scoped ownership, database-backed memberships, and `OWNER`/`ADMIN`/`MEMBER`/`VIEWER` authorization on staging before organization scope becomes mandatory; expose the read/write invoice-client API beta and key-management UI behind the same workspace boundary.
- **v1.4 team operations + API GA:** certify workspace invitations, member administration, encrypted Slack endpoints, reminder delivery, and provider/device evidence; then promote `/api/v1` to GA only after contract, idempotency, revocation, rate-limit, and cross-tenant tests pass on staging.
- **Deferred platform work:** WhatsApp, custom roles, GraphQL, realtime collaboration, and broader API resources (templates, payments, reminders, workspace administration) follow the v1.4 reliability gates.

### Enterprise roadmap exit criteria

- Every business query resolves an active workspace and revalidates membership server-side; a client-supplied organization identifier is never trusted for authorization.
- A migration rehearsal proves personal-workspace backfill, invoice-number uniqueness, orphan detection, and rollback on staging data.
- Provider/device certification evidence is stored with the release, while authorization denial, invitation replay, reminder duplication, and notification failures are observable through audit and uptime telemetry.

---

## Phase 3: Long-term (Enterprise Scale & Advanced AI)

*Focus on enterprise capabilities, architectural evolution, and advanced machine learning.*

| Task | Category | Priority | Effort | Status |
| :--- | :------- | :------- | :----- | :----- |
| Team workspaces with role-based access control (RBAC) | Enterprise | P1 | XL | 🚧 v1.3 Foundation |
| Add multi-tenant organization support | Enterprise | P1 | XL | 🚧 v1.3 Foundation |
| Workspace invitations, member administration, and audit activity | Enterprise | P1 | L | 🚧 v1.4 Foundation |
| Idempotent recurring reminders with Email/Slack adapters | Integrations | P1 | L | 🚧 Implemented; provider certification |
| Implement real-time notifications/WebSocket for invoice status changes | UX/UI | P2 | L | ⏸ Deferred |
| Comprehensive API documentation (OpenAPI/Swagger) | API | P2 | M | 🚧 v1.3 Beta |
| AI: Implement full contextual bandit incorporating diverse user features | AI | P2 | L | 📅 Planned |
| Add API versioning | API | P3 | S | 🚧 `/api/v1` implemented; GA pending |
| Workspace-scoped API keys and scoped invoice/client resources | API | P1 | L | 🚧 v1.3/v1.4 certification |
| Implement GraphQL API layer | API | P3 | L | 📅 Planned |

---

## Effort Estimates Legend

* **S (Small):** < 3 Days
* **M (Medium):** 1-2 Weeks
* **L (Large):** 2-4 Weeks
* **XL (Extra Large):** 1+ Months

## Priority Levels

* **P0:** Critical for stability, security, or core operation.
* **P1:** High business value or critical feature parity.
* **P2:** Important enhancement, improves user experience.
* **P3:** Nice to have, quality of life improvement.
