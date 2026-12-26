# InvoSmart System Architecture

InvoSmart is a multi-tenant invoice and receipt platform with online payments, a customer API, and an optional autonomous AI optimization subsystem. It is one Next.js 16 (App Router) application backed by PostgreSQL, deployed on Vercel.

Related docs: [SECURITY.md](../SECURITY.md) · [DEPLOYMENT.md](./DEPLOYMENT.md) · [DATABASE.md](./DATABASE.md) · [WORKSPACE_RBAC.md](./WORKSPACE_RBAC.md) · [API.md](./API.md) · [INTEGRATIONS.md](./INTEGRATIONS.md) · [AI docs](./ai/) · [ADRs](./adr/)

_Last reviewed against the code: 2026-10-16._

## 1. Container view

```mermaid
flowchart LR
    Browser[Browser<br/>workspace members]
    Recipient[Invoice recipient<br/>public share link]
    ApiClient[Customer API client<br/>Bearer inv_live_ key]
    Cron[Vercel Cron<br/>every minute, 5 min, daily]
    Peers[Federation peers]

    subgraph Vercel["Next.js app (Vercel)"]
        MW[proxy.ts<br/>session gate + CSRF]
        Pages[App Router pages<br/>/app, /auth, /devtools, /share, /receipts]
        Routes[Route handlers<br/>/api/*]
        V1[Customer API<br/>/api/v1/*]
        Lib[lib/*<br/>domain logic]
    end

    PG[(PostgreSQL<br/>Prisma 7)]
    Redis[(Upstash Redis<br/>optional)]

    Stripe[Stripe Checkout]
    Midtrans[Midtrans Snap]
    Resend[Resend email]
    Google[Google OAuth]
    LLM[Gemini or OpenAI]
    Obs[Sentry + PostHog]
    Chat[Slack / Discord webhooks]
    WA[WhatsApp Cloud API]
    Hooks[Webhooks of customers]

    Browser --> MW --> Pages
    MW --> Routes
    Recipient --> Pages
    ApiClient --> MW --> V1
    Cron --> Routes
    Peers --> Routes
    Pages --> Lib
    Routes --> Lib
    V1 --> Lib
    Lib --> PG
    Lib -. rate limits, idempotency .-> Redis
    Lib --> Stripe
    Lib --> Midtrans
    Lib --> Resend
    Lib --> LLM
    Lib --> Chat
    Lib --> WA
    Lib -- signed deliveries --> Hooks
    Lib -. signed FDP events .-> Peers
    Stripe -- signed webhook --> Routes
    Midtrans -- signed notification --> Routes
    Resend -- signed webhook --> Routes
    WA -- signed webhook --> Routes
    Browser --> Google
    Pages -. errors, RUM, events .-> Obs
    Lib -. server events .-> Obs
```

| Container | What runs there | Code |
|---|---|---|
| Proxy | Requires a NextAuth session for `/app/*`, enforces double-submit CSRF on mutating `/api/*` calls, and exempts signed provider webhooks and `/api/v1` bearer requests | `proxy.ts`, `lib/security/csrf.ts` |
| Pages | Authenticated app (`app/app/*`), auth pages (`app/auth/*`), platform-admin DevTools (`app/devtools/*`), pages behind signed links for an invoice, a quote and a client (`app/share/*`), public receipt verification (`app/receipts/[id]/verify`) | `app/` |
| Route handlers | Browser-session JSON API | `app/api/` |
| Customer API | Versioned API authenticated by workspace API keys | `app/api/v1/`, `lib/api-v1/` |
| PostgreSQL | System of record for every entity | `prisma/schema.prisma` |
| Upstash Redis | Optional. Used for rate limits and v1 idempotency. Each use has an in-process fallback (see §6) | `lib/redis.ts`, used by `lib/request-counter.ts`, `lib/api-v1/idempotency.ts` |

## 2. Domains

### Workspaces and tenancy
- An `Organization` (workspace) owns business data. Users join through `Membership`, which has one of four roles: `OWNER`, `ADMIN`, `MEMBER` or `VIEWER` (`prisma/schema.prisma`). New users get a personal workspace (`lib/workspace-provisioning.ts`).
- **Tenancy resolution** (`resolveWorkspaceContext`, `lib/workspaces.ts`): the workspace comes from the `organizationId` query parameter or the `x-organization-id` header. If neither is present, it falls back to the user's `activeOrganizationId`, then to the user's oldest membership. The membership is always checked server-side. Queries are scoped with `workspaceScope()` (`lib/workspaces.ts`), and a client-supplied organization id is never merged into a filter.
- **`WORKSPACE_AUTH_MODE`** (`lib/workspaces.ts`):
  - `compat` (default): falls back to legacy user-owned rows and provisions a personal workspace on demand.
  - `enforce`: fails closed when no membership resolves.
  - Switch to `enforce` only after `npm run db:backfill-workspaces` (`lib/workspace-backfill.ts`). The rollout order is in [WORKSPACE_RBAC.md](./WORKSPACE_RBAC.md).
- **Permissions** come from one matrix (`lib/workspaces.ts`, checked by `hasWorkspacePermission`). Platform administration (DevTools, global flags, uptime) is separate. It is keyed on `User.id` values in `ADMIN_USER_IDS`, not on email addresses (`lib/devtools/access.ts`). See [ADR 014](./adr/014-workspace-tenancy-rbac.md).

### Invoices, clients, templates, export
- The invoice routes (`app/api/invoices/*`) and client routes (`app/api/clients/*`) are workspace-scoped and validated with Zod (`lib/schemas.ts`).
- PDFs are generated on request by `app/api/invoices/[id]/pdf` using pdf-lib (`lib/pdf`, `lib/invoices/pdf.ts`), not when the invoice is created.
- **Recurring invoices** (`lib/recurring`): a schedule stores the content of the invoice; the cron `/api/cron/recurring-invoices` creates one per due date, and emails it if the schedule says so. Templates (`lib/invoices/templates.ts`) are only copied when someone uses them. CSV and `.xlsx` files are written by `lib/spreadsheet`.
- Invoice statuses: `DRAFT`, `SENT`, `PAID`, `UNPAID`, `OVERDUE`, `VOID` (`InvoiceStatus` in `prisma/schema.prisma`). What was paid and credited is stored on the invoice and only changed by `refreshInvoiceBalance` (`lib/invoices/ledger.ts`), under a lock of the invoice row. An issued invoice is voided or credited, not deleted.
- Every change of an invoice goes through `lib/invoices/service.ts` or `ledger.ts`, whoever asks for it: the pages, `/api/v1`, imports, schedules or the assistant.

### Quotes and the client portal
- `lib/quotes` holds quotes with their revisions. A client accepts or declines one revision through a signed link (`/share/quotes/[id]`); an accepted quote becomes an invoice once.
- The portal (`/share/clients/[id]`, `lib/clients/portal.ts`) shows a client their invoices, balance and statement. Replacing the link ends the earlier ones.

### Assistant
- `lib/assistant` lets a language model answer questions about one workspace. The model only names tools; the server runs them in the workspace of the session. Changes are stored as proposals (`AssistantAction`) that run once, after a member confirmed them. See [SECURITY.md](../SECURITY.md#ai-assistant).

### Notifications and webhooks
- `publish()` (`lib/events/publish.ts`) runs in the transaction of a change and writes in-app notifications for the members and deliveries for the webhook endpoints of the workspace (`lib/webhooks`), so an event is sent exactly when its change was saved.

### Invoice delivery and reminders
- **Sending** (`app/api/invoices/[id]/send-email/route.ts`):
  - Builds an HMAC-signed share URL. The key is `INVOICE_SHARE_SECRET`, falling back to `NEXTAUTH_SECRET` (`lib/invoice-delivery.ts`).
  - Sends through Resend with an idempotency key.
  - Records attempts in `Invoice.emailLog`, with up to 3 retries (`lib/invoice-delivery.ts`).
- **Delivery status**: Resend webhooks (`app/api/webhooks/resend`, Standard Webhooks signature verified by `lib/email/resend.ts`) update `emailLog`.
- **Reminders** run as a pipeline of three tables:
  1. `InvoiceReminderRule`: a per-workspace offset in days from the due date.
  2. `InvoiceReminderOccurrence`: created by cron `/api/cron/reminders` for invoices that are `SENT`, `UNPAID` or `OVERDUE`. Occurrences are deduplicated by a unique `occurrenceKey` (`lib/team/reminders.ts`).
  3. `InvoiceReminderDelivery`: one row per channel (EMAIL, WHATSAPP or SLACK), sent by cron `/api/cron/reminder-delivery`. Deliveries use leases (10 minutes), idempotency keys, and up to 5 attempts with backoff (`lib/reminders/deliver.ts`).
- Per-workspace Slack webhook URLs are encrypted with `WORKSPACE_NOTIFICATION_ENCRYPTION_KEY` (`lib/team/secrets.ts`).

### Payments
- **Providers**: Stripe Checkout and Midtrans Snap (`lib/payments/stripe.ts`, `lib/payments/midtrans.ts`).
- **Starting a checkout**: a workspace member with `write` permission starts it from the invoice detail page (`components/payments/CheckoutDialog.tsx`), or the invoice recipient starts it from the public share page through `POST /api/share/checkout`, authorised by the share token (see §3). Both paths use the shared helpers in `lib/payments/checkout.ts`. A checkout can be started for invoices in `SENT`/`UNPAID`/`OVERDUE` only (`DRAFT` and `PAID` are refused with `409`; `PAYABLE_INVOICE_STATUSES` in `lib/payments/lifecycle.ts`). This creates a `PaymentAttempt` with an idempotency key. The attempt is unique per `(provider, idempotencyKey)` and per `(provider, providerOrderId)`, and an active attempt is used again for 30 minutes at Stripe and a day at Midtrans (`ATTEMPT_LIFETIME_MINUTES`). Both providers are told when it ends. A Stripe Checkout Session gets `expires_at` at the attempt expiry, raised to Stripe's 30-minute minimum plus a 2-minute margin, and the attempt expiry is moved to match (`stripeSessionExpiresAt` in `lib/payments/checkout.ts`), so an attempt never expires while its session can still be paid.
- **Attempt states**: `PENDING`, `AUTHORIZED`, `SETTLED`, `EXPIRED`, `CANCELLED`, `FAILED`, `REFUNDED`. Allowed transitions are decided in `decidePaymentTransition` (`lib/payments/lifecycle.ts`).
- **Reconciliation**: signed provider events (Stripe `constructEvent`, Midtrans `verifyMidtransSignature`) are stored once in `PaymentEvent`, which is unique on `(provider, providerEventId)`. Settlement then runs `settleInvoiceOnce` (`lib/payments/settlement.ts`). It locks the attempt and the invoice, records at most one `Payment` per attempt, and flags duplicate settlements for refund or manual review rather than recording them twice. See [ADR 015](./adr/015-payment-providers-webhook-reconciliation.md).
- **Amounts**: currency and amount are re-verified against the invoice on every event (`verifyAmountAndCurrency`). Stripe minor units are handled in `lib/payments/money.ts`.

### Customer API v1
- **Authentication**: bearer API keys `inv_live_<prefix>_<secret>` (`lib/api-keys.ts`). Only a SHA-256 hash of the secret is stored. Each key belongs to one workspace and has a read and a write scope per resource (`lib/api-scopes.ts`). New keys get read-only scopes by default. Keys are managed through `app/api/workspaces/[id]/api-keys/*`, which requires `manage_workspace`.
- **Write idempotency**: writes accept `Idempotency-Key` (`lib/api-v1/idempotency.ts`).
- **Rate limits**: per key, 120 requests/min by default (`lib/api-v1/rate-limit.ts`).
- **Contract**: the OpenAPI document is generated from `lib/openapi.ts` and served at `/api/openapi.json`. Details are in [API.md](./API.md).

### Receipts
- Receipts are created from invoices (`lib/receipts/service.ts`). Each one has a verification token, stamp assets and its own audit trail (`ReceiptAuditLog`).
- Verification is public at `/receipts/[id]/verify`.
- Receipt image scanning uses the LLM client (`app/api/receipts/ai-scan`). The person chooses whether the result becomes an expense or an invoice draft and reviews it before saving; the photo is not stored.

### Expenses
- `lib/expenses` holds expenses and their categories (`app/app/expenses`, `app/api/expenses/*`). A workspace gets the default categories the first time they are read. A default stores a key that the UI translates; an own category stores its name. A category that is in use is archived, not deleted.
- `spentOn` is a calendar date without a time zone. `amount` includes `tax`, which is only filled in when it can be claimed back.

### Import
- `/app/clients/import` and `/app/invoices/import` read a CSV file in three requests to the same route: `preview` (columns and a suggested mapping), `check` (what would happen to every row, without writing) and `import`. The file is sent each time and parsed in memory (`lib/import`); it is never stored. The audit log keeps its SHA-256 hash and the counts.
- The person chooses the columns and how the file writes numbers and dates. A value that does not fit is reported with its row; it is never guessed. Rows with problems are left out, the others are imported.
- Importing a file twice changes nothing: a client is recognized by its email, or by its name when the row has no email, and an invoice by its number, which is unique in the workspace.
- Every invoice goes through `insertInvoice` and `insertManualPayment` in its own transaction. A request stops after 25 seconds and answers how many are left; the page then sends the file again.

### Reports
- `lib/reports` computes receivables by age, revenue by client, tax, the cash-flow forecast and profit for `/app/reports`; `sheets.ts` turns the same results into `.xlsx` and `.csv`. `/app/insight` and `/api/insight/revenue` use them too.
- The database adds everything up (`Payment`, `CreditNote`, `Invoice`, `Expense`), so a report reads one row per client, month or tax. Drafts and void invoices never count, and one report is always in one currency.
- Days, weeks and months follow the workspace's time zone. Their boundaries are computed in the app (`lib/dates.ts`) and passed as UTC timestamps, so the result does not depend on the time zone of the database session.
- Bases: tax counts on the invoice date and a credit note on its own date. Profit counts income on the payment date (default) or the issue date, without tax unless the reader includes it. A refund reduces the payment it belongs to, because the date of a refund is not stored.
- The forecast adds up `SOURCES` in `cash-flow.ts`; today that is only the balance of open invoices.

### Platform features
- **i18n**: `en` and `id` locales (`lib/i18n/locales/`). The user's choice is stored in `User.locale` through `/api/user/locale`.
- **Feature flags**: stored in the database and evaluated by `getFlag()`, with tenant and user targeting (`lib/feature-flags.ts`). Platform admins manage them in `/app/admin/feature-flags`.
- **Uptime**: cron `/api/cron/uptime` checks `UPTIME_MONITORED_ENDPOINTS` (default `/api/health?db=1` on the deployed host: `NEXT_PUBLIC_APP_URL`, `NEXTAUTH_URL` or `https://$VERCEL_URL`) and stores `UptimeCheck` rows. `/api/health/live` (or bare `/api/health`) is a shallow liveness check; `/api/health/ready` (or `/api/health?db=1`) adds a rate-limited `SELECT 1` with a 2 s timeout and answers `503` when it fails. Failures are alerted through `dispatchWebhookAlert` to Slack/Discord (`lib/monitoring/uptime.ts`).
- **Audit logging**: `logAuditEvent` writes to `AuditLog` for invoice, auth, security and AI auto-action events (`lib/audit/auditLogger.ts`).

### AI features
- **LLM client**: `lib/ai.ts` uses Gemini (`gemini-2.5-flash`) when `GEMINI_API_KEY` is set, otherwise OpenAI (`gpt-4o-mini`). The primary is chosen by configuration; when both keys are set, a timeout, network error or HTTP 408/429/5xx is retried once on the other provider, and every call is bounded by `AI_REQUEST_TIMEOUT_MS` (default 20 s). See [ADR 012](./adr/012-gemini-first-ai-provider.md).
- **Uses**: invoice composition from natural language (`app/api/invoices/ai`), receipt scanning, a short text about the workspace's own numbers (`app/api/ai/invoice-insight`; the server reads the numbers, the model only writes about them), theme suggestions, and recommendation explanations.
- **Agents for operators**: six agents (optimizer, learning, governance, insight, recovery, federation) suggest improvements for slow pages, measure the effect, withdraw harmful changes and complete decided experiments. They are off unless their `ENABLE_AI_*` switch is `true`.
  - They reach the database only through `lib/ai/agent-db.ts`, which refuses every table but their own, and change something by themselves only through `lib/ai/auto-actions.ts`, which records the state before and after and can restore it. See [docs/ai/governance.md](./ai/governance.md) and [ADR 018](./adr/018-agents-opt-in-ledger-postgres.md).
  - The autonomy loop (`lib/ai/loop.ts`) runs from the `/api/cron/autonomy` cron every 5 minutes. Its state and pause switch persist in `AutonomyLoopState`; it starts paused. See [docs/ai/autonomy.md](./ai/autonomy.md).

## 3. Key flows

### Invoice → send → pay → reconcile

```mermaid
sequenceDiagram
    actor Member as Workspace member
    participant App as Next.js route handlers
    participant DB as PostgreSQL
    participant Resend
    actor Recipient
    participant PSP as Stripe / Midtrans

    Member->>App: POST /api/invoices (CSRF + session, write permission)
    App->>DB: insert Invoice (organizationId from membership)
    App-->>Member: 201
    Member->>App: POST /api/invoices/:id/send-email
    App->>App: sign share token (INVOICE_SHARE_SECRET)
    App->>Resend: send email (idempotency key)
    App->>DB: append Invoice.emailLog
    Resend-->>App: POST /api/webhooks/resend (Standard Webhooks signature)
    App->>DB: update delivery status in emailLog
    Recipient->>App: GET /share/:id?token=…&action=pay
    Recipient->>App: POST /api/share/checkout (token)
    Note over Member,App: or, signed in: POST /api/payments/{stripe/create-session | midtrans/create}
    App->>DB: create or reuse PaymentAttempt (idempotency key)
    App->>PSP: create checkout
    App-->>Recipient: checkout URL / Snap token
    PSP-->>App: signed webhook / notification
    App->>DB: insert PaymentEvent (unique provider event id)
    App->>DB: lock attempt + invoice, settleInvoiceOnce → Payment, Invoice PAID
```

The email also contains a payment link: the share URL with `?action=pay` (`send-email/route.ts`). The public share page (`app/share/[id]/page.tsx`) shows a pay button (`SharePayButton.tsx`) for payable invoices and, with `action=pay`, starts the default provider once on load: `IDR` → Midtrans, any other currency → Stripe, or whichever single provider is configured and can charge the currency (`pickShareCheckoutProvider` in `lib/payments/checkout.ts`). The button posts `{ invoiceId, token, provider }` to `POST /api/share/checkout`, which verifies the share token (bad, expired or foreign token → `404`), never reads a session or cookie, ignores any client `Idempotency-Key` and uses a server-side key per invoice, provider and 30-second window (a later window reuses the active share attempt), and answers only the Stripe URL or the Snap token. Stripe returns the recipient to the share URL with `payment=success|cancelled`; that parameter is display-only, and the status shown is `invoice.status`, which only the signed webhooks move to `PAID`. Signed-in members still start checkout from the invoice detail page.

### Reminder pipeline

```mermaid
flowchart LR
    Rule[InvoiceReminderRule<br/>offsetDays] -->|/api/cron/reminders| Occ[InvoiceReminderOccurrence<br/>unique occurrenceKey]
    Occ -->|/api/cron/reminder-delivery| Del[InvoiceReminderDelivery<br/>EMAIL / WHATSAPP / SLACK]
    Del -->|lease, retry ≤5| Out[Resend / Slack webhook]
```

### AI optimization loop

```mermaid
flowchart LR
    Cron["/api/cron/autonomy<br/>every 5 min"] --> Loop[lib/ai/loop.ts]
    State[(AutonomyLoopState<br/>paused, nextRunAt, last trust score)] <--> Loop
    PostHog[PostHog query API<br/>page speed] --> Learning
    Loop --> Learning[Learning<br/>measure finished changes]
    Learning --> Recovery[Recovery<br/>withdraw harmful ones]
    Loop --> Optimizer[Optimizer<br/>complete decided experiments]
    Recovery --> Ledger
    Optimizer --> Ledger[lib/ai/auto-actions.ts]
    Ledger --> Actions[(AiAutoAction + AuditLog<br/>state before and after)]
    Operator((Operator)) -->|revert| Ledger
```

### Federation

```mermaid
sequenceDiagram
    participant Local as Local node (lib/federation/bus.ts)
    participant Peer as Peer node
    Local->>Local: own trust report (five numbers)
    Local->>Peer: POST /api/federation/events (Bearer FEDERATION_TOKEN_SECRET; signed)
    Peer->>Peer: verify signature, 5-min freshness, replay check (FederationInboundEvent)
    Peer-->>Local: 202 accepted / 200 duplicate / 401
    Peer->>Local: GET /api/federation/status (Bearer FEDERATION_TOKEN_SECRET)
```

## 4. Technology decisions

| Category | Technology | Purpose | ADR |
|---|---|---|---|
| Framework | Next.js 16 App Router, React 19 | Pages, route handlers, proxy | [001](./adr/001-nextjs-app-router.md), [025](./adr/025-stable-stack-december-2026.md) |
| Language | TypeScript 6 | Type safety | |
| Styling | Tailwind CSS v4 on semantic tokens, in-repo components, charts and drawings; `lottie-web` (light) for two animations, loaded lazily ([DESIGN.md](./DESIGN.md)) | UI | [020](./adr/020-nota-book-design.md), [021](./adr/021-drawings-and-lottie.md), [023](./adr/023-living-surface-dashboard.md), [024](./adr/024-living-surface-everywhere.md) |
| Database | PostgreSQL via Prisma 7 and node-postgres (all environments). PGlite for e2e and integration tests | System of record | [011](./adr/011-postgresql-only.md) (supersedes 002) |
| Shared counters | Upstash Redis, optional, with in-process fallbacks | Rate limits and v1 idempotency | |
| Auth | NextAuth 4 (Credentials + Google), JWT sessions | Browser sessions | |
| Tenancy | Organization + Membership, 4 roles | Workspace isolation and RBAC | [014](./adr/014-workspace-tenancy-rbac.md) |
| Payments | Stripe Checkout, Midtrans Snap | Online invoice payment | [015](./adr/015-payment-providers-webhook-reconciliation.md) |
| Email | Resend | Invoice and reminder delivery | |
| Validation | Zod | Request validation | |
| LLM | Gemini (preferred when configured), OpenAI | Composer, scanner, insights | [012](./adr/012-gemini-first-ai-provider.md) (supersedes 005) |
| Experimentation | Bayesian Beta-Binomial model | Content experiments of the platform | [018](./adr/018-agents-opt-in-ledger-postgres.md) (supersedes 013) |
| Observability | Sentry, PostHog (`posthog-js` in the browser, HTTP on the server) | Errors, RUM, events | [007](./adr/007-sentry-posthog-observability.md) |
| PDF | pdf-lib | Invoice and receipt PDFs | |

## 5. Directory map

```
app/
├── (site)/              # public pages: landing, privacy, terms
├── api/                 # route handlers, one folder per group (index in README.md)
├── app/                 # the signed-in app, and admin/ for platform administrators
├── auth/                # sign-in, registration, confirming an address, resetting a password
├── devtools/            # platform-admin pages: performance, recommendations, results, autonomy loop, federation
├── receipts/[id]/       # public receipt verification
└── share/               # pages behind signed links: invoice, quote, client portal
components/              # UI by domain, and ui/ for the shared parts (DESIGN.md)
src/motion/              # living-ui: motion functions for a scene, plain JavaScript (DESIGN.md)
context/, hooks/         # theme and toasts; small client hooks
lib/
├── api/, api-v1/        # wrappers for routes: session, share link, account, platform admin; the customer API
├── workspaces.ts        # tenancy resolution and permission matrix
├── auth/                # accounts, sessions, two-factor, sign-in limits
├── invoices/, quotes/, recurring/, clients/, expenses/, receipts/, payments/
├── documents/, pdf/     # drafts of a document in the browser; PDF writer
├── reports/, spreadsheet/, import/
├── reminders/, email/, whatsapp/, team/ (Slack, invitations, secrets)
├── events/, notifications/, webhooks/
├── assistant/           # the assistant of a workspace
├── ai/, federation/     # agents of the operator, and reports between deployments
├── security/, net/      # CSRF, CSP; requests to addresses from customers
├── retention/, audit/, monitoring/
└── i18n/, theme/, legal/, pwa/
proxy.ts                 # session gate, CSRF, CSP nonce, request id
prisma/                  # schema.prisma, migrations/, demo data (seed.ts, demo.ts)
server/auth.ts           # NextAuth options
test/                    # e2e (Playwright), integration (Vitest with a real database: db/ and pages/)
```

## 6. Cross-cutting concerns

- **Security** (summary; [SECURITY.md](../SECURITY.md) is the canonical source):
  - Sessions are NextAuth JWTs. Passwords are hashed with bcrypt.
  - Every mutating browser `/api/*` call is CSRF-checked. Security headers are set in `next.config.ts`; the CSP of a page, with a nonce per request, in `proxy.ts` (`lib/security/csp.ts`).
  - Selected routes call `enforceHttps` (`lib/security.ts`) and count requests per user (signed in) or per IP address (public) in a shared window (`lib/rate-limit.ts`). `/api/v1` counts per key.
  - Provider webhooks, cron routes (`CRON_SECRET` bearer, `lib/cron-auth.ts`) and federation peers authenticate with signatures or secrets, not sessions.
- **Caching and the Redis fallback**:
  - If Redis is configured but unreachable, rate limiting falls back to a process-local window, while idempotent writes are refused rather than risk a duplicate (`lib/api-v1/idempotency.ts`).
  - Built assets (`/_next/static`) are served as immutable for a year, icons and preview images for a day (`next.config.ts`).
- **Performance**:
  - A page costs a fixed number of queries (8 to 23), whatever the size of the workspace. The layout and the page share the session and the workspace through `lib/page-session.ts`. Lists are paged and reports are aggregated in SQL.
  - Fonts are served from `app/fonts`. Optional libraries (Sentry, PostHog, web vitals, the Midtrans popup) are loaded when they are needed, not with the page.
  - Measured on 24 December 2026 with a production build, 5,036 invoices and an empty cache (Lighthouse 13.9.1): 92 to 100 for performance on a simulated phone, 100 on a desktop. Repeat for a public page: `npx lighthouse@13 http://localhost:3000/ --preset=desktop`.
- **Installable app**: `app/manifest.ts`; the worker in `lib/pwa/service-worker.js` is served by `app/sw.js/route.ts` with a stamp per build and only answers failed navigations with `/offline.html`. `components/PWARegister.tsx` registers it in production builds and asks before it activates a new version. Icons and link preview images are PNG files drawn by `node scripts/generate-brand-images.mjs`; run it after changing `app/icon.svg` or the landing title.
- **Search engines**: `app/robots.ts`, `app/sitemap.ts` and `lib/site-metadata.ts`. Pages are `noindex` by default. Both languages share one URL (the language is a cookie), so there is no hreflang.
- **Observability**: Sentry client and server configs, PostHog in the browser plus server events through `lib/server-telemetry.ts`, and web-vitals RUM (`lib/rum.ts`). Structured, redacted logs with request ids: `lib/logger.ts`.

## 7. Deployment

The app runs on Vercel with seven Vercel crons (`vercel.json`): webhooks every minute, five every 5 minutes (uptime, reminders, reminder delivery, recurring invoices, autonomy loop) and the daily retention purge. CI and release run in `.github/workflows/release.yml`. The `deploy` job applies database migrations (`prisma migrate deploy`) before `vercel deploy --prod`. [DEPLOYMENT.md](./DEPLOYMENT.md) covers the release order, migrations, rollback and environment configuration.
