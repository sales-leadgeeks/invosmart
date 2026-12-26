# 🚀 InvoSmart

> **Smart AI Invoice & Insight Platform**

![Version](https://img.shields.io/badge/version-1.2.0-blue.svg)
![License](https://img.shields.io/badge/license-MIT-green.svg)
![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue?logo=typescript)

Welcome to **InvoSmart**, a premium, developer-friendly platform for managing invoices and gaining insights powered by AI.

<p align="center">
  <a href="./docs/media/invosmart-motion.mp4?raw=true">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="./docs/media/invosmart-motion-still.webp">
      <img src="./docs/media/invosmart-motion.webp" alt="Moving preview of InvoSmart: drawings travel to the five steps of an invoice, a sheet is pulled off its copy, the dashboard counts up, a payment is stamped, and the theme changes from blue to green, red, violet and dark" width="960">
    </picture>
  </a>
</p>
<p align="center">
  Recorded from the running app with its demo data; waiting times are cut.<br>
  <a href="./docs/media/invosmart-motion.mp4?raw=true"><b>Download the full video</b></a> (36 seconds, 1080p, 5 MB, no sound)
</p>

---

## 📸 Screenshots

They follow the light or dark mode of your GitHub.

<table>
<tr>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/dashboard-dark.webp">
  <img src="./docs/media/dashboard-light.webp" alt="Dashboard: 22,005,250 rupiah outstanding on a glossy blue card, with the overdue part inside it, next to a dark panel that lists the overdue invoices" width="100%">
</picture>

**Dashboard.** What you are owed, and which invoice needs a push.

</td>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/editor-dark.webp">
  <img src="./docs/media/editor-light.webp" alt="New invoice: client and dates, three items, and a dark panel with subtotal, PPN and total next to the buttons" width="100%">
</picture>

**Editor.** Items, PPN and discounts. The total changes while you type.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/invoice-dark.webp">
  <img src="./docs/media/invoice-light.webp" alt="A paid invoice with its total, a Paid stamp, items, payments and history" width="100%">
</picture>

**Invoice.** Balance, payments and history. A payment gets its stamp.

</td>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/shared-dark.webp">
  <img src="./docs/media/shared-light.webp" alt="The page a client opens from the link: amount due, items and the buttons to pay online" width="100%">
</picture>

**For your client.** One link to read, pay and download. No account needed.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/invoices-dark.webp">
  <img src="./docs/media/invoices-light.webp" alt="List of invoices with tabs for each status, search, filters and rows" width="100%">
</picture>

**Invoices.** Filter by status, search, and change many at once.

</td>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/reports-dark.webp">
  <img src="./docs/media/reports-light.webp" alt="Profit report: money received, expenses and profit, with a column chart by month" width="100%">
</picture>

**Reports.** Receivables, revenue, tax, cash flow and profit.

</td>
</tr>
</table>

On a phone:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/phones-dark.webp">
  <img src="./docs/media/phones-light.webp" alt="Four phone screens: dashboard, list of invoices, new invoice, and the page a client pays on" width="960">
</picture>

How it is designed, and how it moves: [docs/DESIGN.md](./docs/DESIGN.md).

---

## 🛠 Tech Stack

- **Framework:** Next.js 15 (App Router)
- **Language:** TypeScript 5.9
- **Library:** React 18
- **Styling:** Tailwind CSS v4
- **Database ORM:** Prisma ORM
- **Caching/Redis:** Upstash Redis

---

## 📋 Prerequisites

Before you begin, ensure you have met the following requirements:

- **Node.js**: 24 LTS
- **npm**: 9+
- **Database**: PostgreSQL (managed via Prisma ORM, see `docs/DATABASE.md`)
- **Optional**: 
  - Upstash Redis account
  - OpenAI API key
  - Google OAuth credentials
  - PostHog account (Analytics)
  - Sentry account (Error Tracking)

---

## ⚡ Quick Start

With Node.js 24, and nothing else installed:

```bash
git clone <repo>
cd invosmart
npm install
npm run local    # → http://localhost:1234
```

`npm run local` creates `.env` with new secrets, starts a database in
`.local/db` (PGlite, no PostgreSQL needed), applies the migrations, fills in demo
data and starts the app. Sign in as `demo@example.com` with the password
`demo-invosmart`. Delete `.local` to start over.

To use your own PostgreSQL instead:

```bash
cp .env.example .env    # then set DATABASE_URL and the secrets
npx prisma migrate dev
npm run db:seed         # Optional: the same demo data
npm run dev
```

Going to production: the
[go-live checklist](./docs/DEPLOYMENT.md#go-live-checklist).

---

## 📜 Scripts

| Script | Command | Description |
|--------|---------|-------------|
| `dev` | `npm run dev` | Start dev server on port 1234 |
| `build` | `npm run build` | Production build |
| `start` | `npm start` | Start production server |
| `lint` | `npm run lint` | ESLint check |
| `test` | `npm run test` | Vitest unit tests |
| `test:e2e` | `npm run test:e2e` | Playwright E2E tests (excludes `@staging`) |
| `test:e2e:smoke` | `npm run test:e2e:smoke` | Playwright `@smoke` subset |
| `test:e2e:contract` | `npm run test:e2e:contract` | No-DB contract gate (app server only) |
| `test:e2e:staging` | `npm run test:e2e:staging` | `@staging` specs against `PLAYWRIGHT_BASE_URL` |
| `test:coverage` | `npm run test:coverage` | Unit and integration tests together, with coverage thresholds |
| `test:integration` | `npm run test:integration` | Vitest DB integration layer |
| `e2e:build` | `npm run e2e:build` | Production build for e2e (see below) |
| `e2e:db` | `npm run e2e:db` | In-memory PGlite Postgres server for e2e |
| `e2e:stub` | `npm run e2e:stub` | Local provider stub server for e2e |
| `e2e:db:probe` | `npm run e2e:db:probe` | PGlite connection probes (needs `e2e:db` running) |
| `e2e:report` | `npm run e2e:report` | Open the Playwright HTML report |
| `db:push` | `npm run db:push` | Push Prisma schema to database |
| `db:studio` | `npm run db:studio` | Open Prisma Studio GUI |
| `local` | `npm run local` | Database, migrations, demo data and dev server in one command |
| `db:seed` | `npm run db:seed` | Create the demo account and its data, once |
| `release` | `npm run release` | Trigger semantic release |

---

## 🔐 Environment Variables

[`.env.example`](./.env.example) is the single, commented reference for every variable the app reads: what each does, whether it is required, and per-environment notes. Copy it to `.env` and fill in what you need. CI runs `npm run docs:env-check`, which fails when code reads a variable that `.env.example` does not list.

- **Platform admins** are configured with `ADMIN_USER_IDS` (user ids, not emails). See [docs/WORKSPACE_RBAC.md](./docs/WORKSPACE_RBAC.md#platform-administrators).
- **Staging / production values** and secret handling: [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) and [SECURITY.md](./SECURITY.md).
- ⚠️ `INVOSMART_E2E_PROVIDER_BASE_URL` is **test-only; never set it in a deployed environment** ([docs/E2E_TESTING.md](./docs/E2E_TESTING.md)).

---

## 📁 Project Structure

```text
invosmart/
├── app/                  # Next.js App Router pages & API routes
│   ├── api/             # Route handlers (see API Reference below)
│   ├── app/             # Authenticated app pages (dashboard, invoices, clients, workspaces, admin, settings)
│   ├── auth/            # Sign-in, registration, password reset and email confirmation pages
│   ├── devtools/        # performance and AI agent pages (platform admins)
│   ├── receipts/        # Public receipt verification
│   └── share/           # Public signed invoice links
├── components/          # React UI components (auth, invoices, layout, payments, telemetry, ui)
├── context/             # React contexts (theme, toast)
├── emails/              # React Email templates
├── hooks/               # Custom React hooks
├── lib/                 # Core business logic
│   ├── ai/              # AI agent modules (docs/ai/)
│   ├── api-v1/          # Customer API auth, rate limits, idempotency
│   ├── audit/           # Audit logging
│   ├── federation/      # reports between deployments (FDP)
│   ├── payments/        # Stripe / Midtrans checkout & settlement
│   ├── security/        # CSRF, CSP
│   ├── team/            # Workspaces, reminders, Slack delivery
│   └── …                # one folder per domain (docs/ARCHITECTURE.md)
├── middleware/          # Request middleware helpers
├── prisma/              # Database schema, migrations & seeds
├── scripts/             # Release, e2e and docs tooling
├── server/              # NextAuth configuration
├── test/                # Integration, e2e (Playwright) and extra unit tests
├── types/               # TypeScript declarations
├── docs/                # Documentation (index: docs/README.md)
└── public/              # Static assets
```

---

## ✨ Key Features

- 🧾 **Invoices**: numbering per workspace, taxes (PPN), discounts, credit notes, voiding, history, templates, recurring schedules, PDF.
- 📝 **Quotes**: sent as a link that the client accepts or declines, then turned into an invoice.
- 💳 **Payments**: Midtrans and Stripe checkout with signed webhooks, refunds and disputes; payments recorded by hand, in part or in full; receipts anyone can verify.
- ✉️ **Delivery and reminders**: invoices and reminders by email, reminders by WhatsApp and Slack, with delivery status and retries.
- 👥 **Client portal**: one link where a client sees their invoices, balance and statement.
- 📊 **Money overview**: dashboard, receivables by age, revenue by client, tax, cash-flow forecast and profit; expenses with categories.
- 🤖 **AI help**: invoice drafts from text, receipt scans, a summary of the numbers, and an assistant that answers questions and prepares changes for you to confirm.
- 🔁 **Import and export**: clients and invoices from CSV; lists, reports and the whole workspace to Excel or CSV.
- 🏢 **Teams**: workspaces with four roles, invitations, ownership transfer and an audit log.
- 🔌 **For other software**: a versioned API with scoped keys, and signed webhooks.
- 🔒 **Accounts**: confirmed addresses, two-factor sign-in, Google sign-in, sessions you can end, data export and deletion.
- 🎨 **Interface**: Indonesian and English, dark and light, built for phones and keyboards, installable.
- 🛠 **For operators**: feature flags, uptime checks, error tracking, page speed, experiments and six optional AI agents.

---

## 🌐 API Reference

Route handlers live under `app/api/`. This is an index by domain; the linked docs are the contracts.

| Domain | Route prefixes | Reference |
|--------|----------------|-----------|
| **Auth** | `/api/auth/[...nextauth]`, `/api/auth/register` | [SECURITY.md](./SECURITY.md#authentication) |
| **Account** | `/api/account` (name, delete), `/api/account/export`, `/api/account/password` (+ `/forgot`, `/reset`), `/api/account/email` (+ `/confirm`, `/confirmation`), `/api/account/sessions`, `/api/account/two-factor` (+ `/recovery-codes`) | [SECURITY.md](./SECURITY.md#authentication) |
| **Invoices** | `/api/invoices`, `/api/invoices/[id]` (+ `/pdf`, `/send-email`, `/payments`, `/credit-notes`, `/void`, `/duplicate`), `/api/invoices/bulk`, `/api/invoices/recurring/*`, `/api/invoices/export` (`.csv`, or `.xlsx` with `?format=xlsx`), `/api/invoices/import` and `/api/clients/import` (CSV), `/api/invoices/templates/*`, `/api/invoices/ai`, `/api/clients/*` | session API, workspace-scoped |
| **Expenses** | `/api/expenses`, `/api/expenses/[id]`, `/api/expenses/categories/*`, `/api/expenses/export` (`.xlsx`, or `.csv` with `?format=csv`) | session API, workspace-scoped |
| **Reports** | `/api/reports/[report]/export` (`aging`, `revenue`, `tax`, `cash-flow`, `profit`; `.xlsx`, or `.csv` with `?format=csv`), `/api/insight/revenue` | session API, workspace-scoped |
| **Payments** | `/api/payments`, `/api/payments/[attemptId]`, `/api/payments/{stripe,midtrans}/*` | [docs/INTEGRATIONS.md](./docs/INTEGRATIONS.md) |
| **Quotes** | `/api/quotes`, `/api/quotes/[id]` (+ `/status`, `/decision`, `/convert`, `/send-email`, `/pdf`) | session API, workspace-scoped |
| **Public share** | `/api/share/*`: checkout, quote answers, and invoice, quote, receipt and statement PDFs, authorised by a signed link, no session | [SECURITY.md](./SECURITY.md#public-links), [docs/INTEGRATIONS.md](./docs/INTEGRATIONS.md#payments) |
| **Workspaces & team** | `/api/workspaces/*` (settings, tax rates, webhooks, members, invitations, API keys, notifications, reminder rules), `/api/workspace-invitations/[token]/accept` | [docs/WORKSPACE_RBAC.md](./docs/WORKSPACE_RBAC.md) |
| **Customer API v1** | `/api/v1/*` (invoices, clients, payments, quotes, templates, recurring invoices, reminders), `/api/openapi.json` | [docs/API.md](./docs/API.md) |
| **Receipts** | `/api/receipts/*` | |
| **Assistant** | `/api/assistant` (ask, clear), `/api/assistant/actions/[id]` (confirm, cancel) | [SECURITY.md](./SECURITY.md#ai-assistant) |
| **AI agents** | `/api/ai/*`, `/api/opt/*` (experiments, automated actions), `/api/federation/{status,events}` | [docs/ai/](./docs/ai/) |
| **Admin / platform** | `/api/admin/*` (feature flags, uptime, audit logs), `/api/devtools/*` (loop, measurements, recommendations) | [docs/WORKSPACE_RBAC.md](./docs/WORKSPACE_RBAC.md#platform-administrators) |
| **Reminders & notifications** | `/api/reminders/*` (deliveries, retry), `/api/notifications/*` (own list, unread count, preferences) | [docs/runbooks/reminder-delivery.md](./docs/runbooks/reminder-delivery.md) |
| **User settings** | `/api/user/{locale,theme}` | |
| **Cron** | `/api/cron/{uptime,reminders,reminder-delivery,recurring-invoices,autonomy}` (Vercel Cron, every 5 min; `/api/cron/webhooks` every minute; `CRON_SECRET`; the autonomy loop ships paused), `/api/cron/retention` (daily 03:00 UTC data-retention purge, gated by `RETENTION_ENABLED`) | [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) |
| **Webhooks** | `/api/payments/stripe/webhook`, `/api/payments/midtrans/notification`, `/api/webhooks/resend`, `/api/webhooks/whatsapp` | [docs/INTEGRATIONS.md](./docs/INTEGRATIONS.md) |
| **Health** | `/api/health/live` (shallow), `/api/health/ready` (adds a database ping); `/api/health` and `/api/health?db=1` answer the same (the latter is the uptime cron's default probe) | [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) |

---

## 🔐 Authentication

InvoSmart uses [NextAuth.js](https://next-auth.js.org/) for robust and secure authentication. 
- **Flow**: Signed session tokens that the server checks against the account on every request, so a password change or "sign out everywhere" ends them at once.
- **Accounts**: Email confirmation, password reset by email, two-factor sign-in with recovery codes, password and address changes, and recent sign-ins on `/app/profile`.
- **Route Protection**: Middleware requires a session for `/app/*`; `/devtools/*` and global admin pages/APIs additionally require platform-admin identity (`ADMIN_USER_IDS`) enforced in the page, API route or server action itself.
- **Providers**: Out-of-the-box support for Google OAuth. Configure `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to enable social login.

---

## 🧠 AI Agent System

Six optional agents help the people who run a deployment: they suggest improvements for slow pages, measure the effect, withdraw what did harm and complete decided experiments. They are off by default, cannot read or change customer data, and everything they change by themselves is recorded and can be reverted. More:
- [Architecture Details](docs/ARCHITECTURE.md)
- [AI subsystem docs](docs/ai/)
- [Agent & contributor instructions](AGENTS.md)

---

## 🧪 Testing

We ensure reliability through comprehensive testing:
- **Unit Tests**: Powered by Vitest. Run using `npm run test`.
- **E2E Tests**: Powered by Playwright against a real in-memory Postgres (PGlite) and a local provider stub; no `.env`, database or provider account needed. Requires Node 24 and `npx playwright install chromium`.
- **`e2e:build`**: runs `next build` with the fixed e2e `NEXT_PUBLIC_*` values and writes `.next/e2e-build.json` (a fingerprint of those values plus `git rev-parse HEAD`) so the Playwright config can detect a stale build. A plain `npm run build` removes the stamp.
- **Coverage**: `npm run test:coverage` fails below 80% of all lines, or 95% for money, numbering, invoices, payments and authorization.

```bash
npm run e2e:build            # once per code change (~3 min); E2E_APP_PORT=<port> if 3000 is busy, same value for the run
npm run test:e2e:smoke       # @smoke tier (PR gate)
npm run test:e2e             # full local tier (everything except @staging)
npm run test:integration     # Vitest DB integration layer (own PGlite)
npm run test:coverage        # unit and integration tests with thresholds
npm run test:e2e:contract    # no-DB browser contract gate
npm run test:stub            # provider stub self-tests
npm run test:db-support      # DB guard, schema helper and pglite-server filter tests
npm run typecheck:e2e        # typecheck test/e2e and playwright.config.ts
node scripts/e2e-coverage-check.mjs   # every page and API route has a scenario or a waiver
```

Architecture, environment, tiers, CI budgets, how to add a scenario and the known expected failures: [docs/E2E_TESTING.md](docs/E2E_TESTING.md).

---

## 🚀 Deployment

InvoSmart deploys to Vercel from GitHub Actions ([`.github/workflows/release.yml`](./.github/workflows/release.yml)):
- **Pushes to `main` and PRs to `main`** run `build-and-test` (release check, Prisma validate, lint, `docs:env-check`, `docs:route-check`, `docs:link-check`, typecheck, unit tests, DB integration tests, build) and the `e2e-smoke` Playwright tier. The full e2e tier runs nightly ([`e2e-full.yml`](./.github/workflows/e2e-full.yml)).
- **A push to `main`** then runs `release` (semantic-release). When it publishes a version (`feat:`/`fix:` commits since the last `v*` tag), `deploy` ships that release commit (`vercel deploy --prod`) and the `@staging` tier runs. Pushing a tag deploys nothing.
- **Database migrations** are applied by the `deploy` job (`prisma migrate deploy`, before `vercel deploy`) using the `PRODUCTION_DATABASE_URL` secret of the `production` GitHub environment, which the repository owner creates (direct, non-pooled connection string).
- **Crons** (`vercel.json`): `/api/cron/uptime`, `/api/cron/reminders`, `/api/cron/reminder-delivery`, `/api/cron/recurring-invoices`, `/api/cron/autonomy`, every 5 minutes (the autonomy loop runs only after a platform admin resumes it in DevTools; minimum interval 5 minutes, see [ADR 016](./docs/adr/016-autonomy-loop-cron-scheduling.md)); `/api/cron/retention`, daily at 03:00 UTC (purges nothing until `RETENTION_ENABLED=true`; see [SECURITY.md](./SECURITY.md#retention-and-deletion)).

Release order, rollback and verification: [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md). Staging certification: [docs/runbooks/release-certification.md](./docs/runbooks/release-certification.md).

---

## 🤝 Contributing

1. Branch from `main` (`feat/…`, `fix/…`, `docs/…`, `test/…`) and use [Conventional Commits](https://www.conventionalcommits.org/) (semantic-release reads them).
2. Before pushing, run the same gates CI runs:
   ```bash
   npm run lint && npm run typecheck && npm run test && npm run docs:env-check && npm run docs:route-check && npm run docs:link-check
   ```
   Run `npm run test:integration` / `npm run test:e2e:smoke` when you touch the database or user flows.
3. Open a PR to `main` and fill in the [PR template](./.github/pull_request_template.md), including which docs you updated (see "Saat mengubah X, perbarui Y" in [AGENTS.md](./AGENTS.md)).
4. `build-and-test` and `e2e-smoke` must be green before merge. Docs and security-sensitive paths are owned per [CODEOWNERS](./.github/CODEOWNERS).

---

## 📚 Documentation Index

The full index is [docs/README.md](docs/README.md). Start with:

- 🏗️ [Architecture Overview](docs/ARCHITECTURE.md)
- 🚀 [Deployment](docs/DEPLOYMENT.md)
- 🔒 [Security & privacy](SECURITY.md)
- 👥 [Workspaces & RBAC](docs/WORKSPACE_RBAC.md)
- 🧪 [E2E testing](docs/E2E_TESTING.md)
- 🤖 [Agent & contributor instructions](AGENTS.md)

---

## 📄 License

This project is licensed under the **MIT** License.
