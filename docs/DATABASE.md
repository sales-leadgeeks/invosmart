# InvoSmart Database Documentation

This document outlines the database architecture, environment configuration, migration workflows, schema models, and utility CLI commands for the InvoSmart application.

---

## 1. Architecture Overview

InvoSmart uses **PostgreSQL** as its primary relational database management system (RDBMS) for both development and production environments, interfaced via **Prisma ORM** (`@prisma/client`).

Key architectural highlights:
- **Unified Engine**: PostgreSQL is used consistently across local development and production environments, eliminating dialect mismatches.
- **Declarative Schema**: Database structure is defined in `prisma/schema.prisma` using `provider = "postgresql"` and `url = env("DATABASE_URL")`.
- **Versioned Migrations**: Declarative schema changes are tracked and deployed using Prisma's versioned migration system (`prisma/migrations/`).
- **Rich Data Types**: Native PostgreSQL features are utilized, including `JSONB` for flexible metadata storage (e.g. audit details, AI payloads), PostgreSQL Enum types, precision timestamps, and composite indexing.

---

## 2. Environment Configuration

The application expects a `DATABASE_URL` environment variable configured with a PostgreSQL connection string.

### Connection String Format
```env
DATABASE_URL="postgresql://<USER>:<PASSWORD>@<HOST>:<PORT>/<DATABASE_NAME>?schema=<SCHEMA>"
```

### Development Environment Configuration
For local development, copy `.env.example` to `.env` or export `DATABASE_URL`:
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/invosmart?schema=public"
```

### Production Environment Configuration
```env
DATABASE_URL="postgresql://invosmart_prod_user:secure_password@db.example.com:5432/invosmart_prod?schema=public&sslmode=verify-full"
```

Prisma 7 connects through node-postgres (`lib/db-adapter.ts`), which reads these parameters of the URL:

| Parameter | Default | Meaning |
|---|---|---|
| `sslmode` | none | `verify-full` encrypts the connection and checks the server's certificate. A provider that signs with its own authority (Supabase, AWS RDS) also needs `sslrootcert=<path to its CA file>`; without it the app cannot connect |
| `connection_limit` | 5 | Connections per process |
| `pool_timeout` | 10 | Seconds a query waits for a connection before it fails |
| `max_idle_connection_lifetime` | 300 | Seconds until an unused connection is closed; `0` keeps it |

The Prisma CLI (`migrate deploy`) reads the URL with its own code. It encrypts the connection, but checks the certificate only with `sslmode=require&sslaccept=strict`, and takes the authority's file as `sslcert=<path>`.

After a failed statement outside a transaction (a duplicate, for example) node-postgres replaces that connection. `pgbouncer=true` is not needed: the adapter does not name its prepared statements.

### Docker Local PostgreSQL Setup (Optional)
To spin up a local PostgreSQL instance quickly using Docker:
```bash
docker run --name invosmart-postgres \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=invosmart \
  -p 5432:5432 \
  -d postgres:15-alpine
```

---

## 3. Migration Workflow

InvoSmart uses Prisma's migration workflow to manage schema evolution safely.

### 3.1 Local Migration Creation (`npx prisma migrate dev`)
When modifying `prisma/schema.prisma` during development:
```bash
npx prisma migrate dev --name <descriptive_migration_name>
```
This command:
1. Validates the schema changes against `prisma/schema.prisma`.
2. Generates a new SQL migration file under `prisma/migrations/<timestamp>_<migration_name>/`.
3. Applies the SQL migration to your local PostgreSQL database.
4. Regenerates the `@prisma/client` TypeScript types.

### 3.2 Production Migration Execution (`npx prisma migrate deploy`)
Apply pending migrations to a staging or production database with:
```bash
npx prisma migrate deploy
```
This command applies any pending versioned migrations from `prisma/migrations/` to the target database without modifying schema files or prompting for input.

In production the `deploy` job in `.github/workflows/release.yml` runs this command automatically, after `prisma generate` and before `npm run build` and `vercel deploy --prod`, with `DATABASE_URL` taken from the `PRODUCTION_DATABASE_URL` secret of the `production` GitHub environment (created by the repository owner). That secret must be the **direct (non-pooled) connection string**: this schema declares no `directUrl`, so the URL is used for DDL, and a PgBouncer/transaction-pooled URL breaks the advisory lock `migrate deploy` takes. Staging migrations are still applied by hand, and `npm run release:certify` only runs `prisma migrate status`. Release order, the manual fallback and the environment setup are in [DEPLOYMENT.md](./DEPLOYMENT.md#database-migrations).

### 3.3 Checking Migration Status (`npx prisma migrate status`)
To verify whether the database schema is up to date with existing migrations:
```bash
npx prisma migrate status
```

### 3.4 Initial Baseline Migration
The baseline PostgreSQL migration is located at:
`prisma/migrations/20260811000000_init_postgresql_schema/migration.sql`

This migration creates the original 18 tables and 8 PostgreSQL enum types (the Phase 1 core, AI and audit models), with their indexes and foreign keys. Later migrations add the rest. CI replays the whole chain on an empty database and fails on any difference from `prisma/schema.prisma` (`E2E_SCHEMA_MODE=migrate node test/e2e/support/db/serve.mjs --check`).

| Migration | Tables added | Enums added |
|---|---|---|
| `20260811000000_init_postgresql_schema` | 18 | 8 |
| `20260811120000_repair_client_and_missing_columns` | 3 (`Client`, `Organization`, `Membership`) | 1 |
| `20260811171520_add_m0_phase2_models` | 3 | 0 |
| `20260812170000_payment_idempotency` | 0 (constraints/indexes) | 0 |
| `20260812173000_payment_attempts_events` | 2 | 2 |
| `20260813120000_workspace_rbac_foundation` | 0 (backfill, constraints) | 0 |
| `20260813130000_team_operations` | 4 | 0 |
| `20260814100000_invoice_reminder_deliveries` | 1 | 1 |
| `20260814110000_api_keys` | 1 | 0 |
| `20260827070000_add_performance_indexes` | 0 (indexes) | 0 |
| `20261016170000_federation_inbound_events` | 1 | 0 |
| `20261016180000_cron_lease` | 1 | 0 |
| `20261017090000_autonomy_loop_state` | 1 | 0 |
| `20261224090000_reconcile_schema_drift` | 0 (constraints/indexes) | 0 |
| `20261225220000_expenses` | 2 (`ExpenseCategory`, `Expense`) | 0 |
| `20261226100000_agent_actions` | 0 (columns, 3 indexes, 2 enum values) | 0 |

### 3.4.1 Reconciling an existing database

Until 2026-12-24 the chain could not build an empty database: `20260811171520_add_m0_phase2_models` referred to `Client` before any migration created it, and `20260813120000_workspace_rbac_foundation` used `ON CONFLICT` on an index it had not created yet. `20260811120000_repair_client_and_missing_columns` creates those objects early, and `20261224090000_reconcile_schema_drift` closes the remaining gap with `schema.prisma`. No historical migration file was edited, so recorded checksums stay valid. Both new migrations are guarded and safe on a database that already has the objects.

Back up first (see [runbooks/backup-restore.md](./runbooks/backup-restore.md)), then run `npx prisma migrate status` and pick the matching row:

| State of the database | What to do |
|---|---|
| Empty | `npx prisma migrate deploy` |
| Every migration up to `20261017090000` is recorded as applied | `npx prisma migrate deploy`. The repair migration is reported as pending although it is older than applied ones; `migrate deploy` applies it anyway, as a no-op or to fill in missing objects |
| `20260811171520` (or `20260813120000`) is recorded as **failed** (`P3009`/`P3018`) | The failed migration rolled back completely. Run `npx prisma migrate resolve --rolled-back <name>`, then `npx prisma migrate deploy` |
| Created with `prisma db push`, no `_prisma_migrations` table (`P3005`) | Mark what the database already contains as applied: `npx prisma migrate resolve --applied <name>` for each migration up to and including `20261017090000`, **except** `20260811120000`. Then `npx prisma migrate deploy` |

Afterwards confirm there is no drift; the command prints an empty migration and exits 0:

```bash
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script --exit-code
```

`20261224090000` clears `Invoice.clientId` values that point to a client that no longer exists (only possible on a database that lacked the foreign key) and drops the per-user client email index; client emails are unique per workspace.

### 3.5 Payment Lifecycle Migration

The additive payment lifecycle migration is located at:
`prisma/migrations/20260812173000_payment_attempts_events/migration.sql`

Apply it with `npx prisma migrate deploy` before enabling provider webhooks in a staging or production environment. It is safe for existing invoices and settled `Payment` rows: `PaymentAttempt` is nullable on legacy records, while new checkout and webhook flows persist attempts and events.

### 3.6 Customer API Key Migration

The additive API credential migration is located at:
`prisma/migrations/20260814110000_api_keys/migration.sql`

`ApiKey` records are workspace-scoped and persist only a SHA-256 digest of the
private credential. Prefix lookup, scopes, expiry, revocation, and last-use
timestamps support the versioned customer API without exposing raw secrets.

### 3.7 Money migration

`20261224100000_money_minor_units` (expand step of [ADR 017](./adr/017-money-in-minor-units.md)) adds `BIGINT` columns in minor units next to the old `Int` columns, converts every existing row, and installs the `money_sync` triggers that keep both sets equal, whichever release writes. The old columns are `@ignore`d in `schema.prisma`.

`20261224130000_invoice_ledger` adds a manual `Payment` row for every invoice that was marked paid by hand, so that `Invoice.paidMinor` equals its payments.

**Contract step, in a later release** once no deployment of the previous one can be rolled back to: drop the triggers, the functions `money_sync*`, `money_factor`, `money_to_legacy` and `money_scale_items`, and the columns marked `@ignore` (`subtotal`, `tax`, `total`, `items`, `paidAmount`, `refundedAmount`, `amount`).

### 3.8 Numbering, taxes and schedules

| Migration | What it adds |
|---|---|
| `20261224110000_number_sequences` | `NumberSequence`, seeded with the highest number in use per workspace and month; `Organization.timeZone`; receipt numbers unique per workspace |
| `20261224120000_workspace_tax` | `TaxRate` and the workspace's business details; tax, discount and inclusive columns on invoices and templates. Existing workspaces get the 10% "Tax" they were charging as their default; existing invoices keep their amounts and get matching tax lines |
| `20261224130000_invoice_ledger` | `CreditNote`, `InvoiceEvent`, `Invoice.paidMinor`/`creditedMinor`/`voidedAt`, the status `VOID` |
| `20261224140000_recurring_invoices` | `RecurringInvoice` and the link from an invoice to its occurrence |
| `20261224150000_quotes_and_portal` | `Quote`, `Invoice.quoteId`, `Client.portalVersion` |
| `20261224160000_events_and_delivery_health` | `Notification`, `WebhookEndpoint`, `WebhookDelivery`, `Client.emailProblem`, delivery results on reminders |
| `20261227100000_workspace_setup` | `Organization.paymentInstructions` and `Organization.setupSkipped` |
| `20261227110000_delegated_access` | `WebhookEndpoint.createdById`; revokes open API keys and invitations of people who no longer manage the workspace |

---

## 4. Data Model

`prisma/schema.prisma` is the source of truth for fields, types and indexes. This section explains what each model is for, how models relate, and **who owns each row**. Ownership is what every authorization check in [WORKSPACE_RBAC.md](./WORKSPACE_RBAC.md) is built on.

### 4.1 Ownership rules

| Ownership | Meaning | Models |
|---|---|---|
| **Workspace (required)** | `organizationId` is non-null with a cascading FK to `Organization`. Access is decided by `Membership`. | `Membership`, `WorkspaceInvitation`, `WorkspaceNotificationEndpoint`, `InvoiceReminderRule`, `InvoiceReminderOccurrence`, `ApiKey`, `TaxRate`, `RecurringInvoice`, `Quote`, `Notification` (one row per member), `WebhookEndpoint` |
| **Workspace with legacy user fallback** | `organizationId` is **nullable** (`onDelete: SetNull`) and `userId` is required. While `WORKSPACE_AUTH_MODE=compat`, rows with no organization are scoped to their `userId` (the `LEGACY` role in `lib/workspaces.ts`). Under `enforce`, only membership grants access. | `Invoice`, `Client`, `InvoiceTemplate` |
| **Inherited from parent** | No ownership column of their own. Access follows the parent row, and they are deleted with it (`onDelete: Cascade`). | `Payment`, `PaymentAttempt`, `PaymentEvent`, `CreditNote`, `InvoiceEvent` (via `Invoice`); `Receipt`, `ReceiptAuditLog` (via `Payment`); `InvoiceReminderDelivery` (via `InvoiceReminderOccurrence`); `WebhookDelivery` (via `WebhookEndpoint`) |
| **Tenant-tagged, no FK** | A free-form tenant string or nullable `organizationId` without a foreign key. Readers must filter on it. | `AuditLog.tenantId`, `FederationMetrics.tenantId`, `FederationInboundEvent.tenantId` (names of deployments) |
| **Global / platform** | Not tenant data. Only platform admins can read or change it (see [WORKSPACE_RBAC.md](./WORKSPACE_RBAC.md#platform-administrators)). | `User` (identity), `FeatureFlag`, `UptimeCheck`, `CronLease`, `NumberSequence` (keyed by workspace id), `AutonomyLoopState`, `OptimizationLog`, `ExplanationLog`, `AgentEventLog`, `ContentExperiment` and its variants and metrics, `AiAutoAction` |

Money is a `BIGINT` in the currency's minor unit (USD 10.50 is `1050`, Rp 150.000 is `150000`), in columns ending in `Minor`. The currency is stored next to it. Prisma exposes the fields without the suffix, as numbers ([ADR 017](./adr/017-money-in-minor-units.md)).

### 4.2 Core business ERD

```mermaid
erDiagram
    User ||--o{ Membership : "has"
    User ||--o{ AccountToken : "emailed links"
    User ||--o{ RecoveryCode : "two-factor fallback"
    Organization ||--o{ Membership : "has"
    Organization ||--o{ WorkspaceInvitation : "issues"
    User ||--o{ WorkspaceInvitation : "invites (invitedById)"
    Organization ||--o{ ApiKey : "owns"
    User ||--o{ ApiKey : "creates (createdById)"
    Organization ||--o{ Client : "owns (nullable)"
    User ||--o{ Client : "created by"
    Organization ||--o{ Invoice : "owns (nullable)"
    User ||--o{ Invoice : "created by"
    Client |o--o{ Invoice : "billed (clientId)"
    Organization ||--o{ InvoiceTemplate : "owns (nullable)"
    Client |o--o{ InvoiceTemplate : "default client"
    Organization ||--o{ ExpenseCategory : "owns"
    Organization ||--o{ Expense : "owns"
    ExpenseCategory ||--o{ Expense : "groups"
    Client |o--o{ Expense : "made for"
    Invoice ||--o{ PaymentAttempt : "checkout"
    PaymentAttempt ||--o{ PaymentEvent : "webhook history"
    Invoice ||--o{ Payment : "ledger"
    PaymentAttempt |o--o{ Payment : "settles"
    Payment ||--o{ Receipt : "proof"
    Invoice ||--o{ CreditNote : "reduced by"
    Invoice ||--o{ InvoiceEvent : "history"
    Organization ||--o{ TaxRate : "charges"
    Organization ||--o{ RecurringInvoice : "schedules"
    RecurringInvoice |o--o{ Invoice : "creates"
    Organization ||--o{ Quote : "offers"
    Quote |o--o| Invoice : "becomes"
    Organization ||--o{ InvoiceReminderRule : "defines"
    InvoiceReminderRule ||--o{ InvoiceReminderOccurrence : "materializes"
    Invoice ||--o{ InvoiceReminderOccurrence : "reminded"
    InvoiceReminderOccurrence ||--o{ InvoiceReminderDelivery : "per channel"
    User |o--o{ AuditLog : "actor (SetNull)"
```

`AuditLog.tenantId` holds an `Organization.id` but has no foreign key, so it is not drawn as a relation.

### 4.3 Identity & tenancy

| Model | Purpose | Key relationships / constraints | Ownership | Status / enum |
|---|---|---|---|---|
| `User` | Account identity: credentials (bcrypt `password`, null for Google-only accounts), `emailVerifiedAt` (when the address was last proven), `sessionVersion` (copied into session tokens; raising it signs out every session), `deletedAt` (the person deleted the account; only an empty row is left), two-factor (`twoFactorSecret` encrypted like Slack URLs, `twoFactorEnabledAt`, `twoFactorLastStep` against reuse of a code), branding and theme preferences, `locale`, `defaultCurrency`. `activeOrganizationId` is only a hint and is always rechecked against `Membership`. | Has memberships, invoices, clients, templates, audit logs, sent invitations, created API keys. `email` is unique. | Global identity | — |
| `Organization` | A workspace. Every signup gets a personal one (`lib/workspace-provisioning.ts`). Holds branding, currency, time zone, document language, business details, payment instructions (`paymentInstructions`, printed on open invoices), tax settings and whether the setup checklist was hidden (`setupSkipped`). `closedAt` is set when the owner closed it: nobody has access and only financial records are left. | Owns members, invoices, clients, templates, invitations, notification endpoints, reminder rules, API keys. | Root of a tenant | — |
| `Membership` | The user ↔ workspace link that carries the role. It is the only source of authorization. | `@@unique([organizationId, userId])`. Cascades with both sides. | Workspace | `WorkspaceRole`: `OWNER`, `ADMIN`, `MEMBER`, `VIEWER` |
| `AccountToken` | A single-use link sent by email: `CONFIRM_EMAIL` (24 h) or `RESET_PASSWORD` (1 h). Only the SHA-256 `tokenHash` is stored, with the address the link was sent to. Using a token deletes it; expired ones are deleted when the user asks for a new one. | `tokenHash` is unique. Cascades with `User`. | Global identity | `AccountTokenPurpose` |
| `RecoveryCode` | Signs in once without the authenticator app. Only the SHA-256 `codeHash` is stored; using a code deletes it. | `@@unique([userId, codeHash])`. Cascades with `User`. | Global identity | — |
| `WorkspaceInvitation` | A one-time invitation that expires after seven days. Only the SHA-256 `tokenHash` is stored. | `invitedById` → `User`. `tokenHash` is unique. | Workspace | `WorkspaceRole` (only `ADMIN`/`MEMBER`/`VIEWER` can be invited). State is implied by `acceptedAt` / `revokedAt` / `expiresAt`. |
| `WorkspaceNotificationEndpoint` | Per-workspace provider settings (currently Slack). The webhook URL is stored encrypted in `secretCiphertext` with `WORKSPACE_NOTIFICATION_ENCRYPTION_KEY` (AES-256-GCM): `v1:<iv>:<tag>:<ct>` (legacy) or `v2:<key fingerprint>:<iv>:<tag>:<ct>`. `npm run secrets:reencrypt` rewrites every row with the active key after a rotation ([SECURITY.md](../SECURITY.md#notification-key-rotation)). | `@@unique([organizationId, type])` | Workspace | `enabled` flag |

### 4.4 Invoicing & clients

| Model | Purpose | Key relationships / constraints | Ownership | Status / enum |
|---|---|---|---|---|
| `Invoice` | An invoice. `client` is a denormalised client name, `items` holds line items as JSON (`lineItems` column), `taxes` the taxes as charged. `number` is `INV-YYYYMM-NNN` from `NumberSequence` (`lib/numbering.ts`), by the month in the workspace's time zone. `paid` (net of refunds) and `credited` are derived. | `@@unique([organizationId, number])`, `@@unique([recurringId, recurringOn])`. Optional `clientId` → `Client`. Has payment attempts, payments, credit notes, events and reminder occurrences. | Workspace + legacy `userId` | `InvoiceStatus`: `DRAFT`, `SENT`, `PAID`, `UNPAID`, `OVERDUE`, `VOID` |
| `CreditNote` | Reduces what is owed on an issued invoice. `number` is `CN-YYYYMM-NNN`; `taxes` is the credited part of each invoice tax. | `@@unique([organizationId, number])` | Via `Invoice` | — |
| `InvoiceEvent` | The history shown on the invoice page, written in the transaction of the change. The audit log is separate: it is best effort and expires. | → `Invoice` (cascade) | Via `Invoice` | `type` (string, `InvoiceEventType` in `lib/invoices/ledger.ts`) |
| `RecurringInvoice` | A schedule that creates invoices ([DEPLOYMENT.md](./DEPLOYMENT.md#scheduled-jobs)). Dates are calendar dates in the workspace's time zone; occurrences count from `startOn`, so a schedule on the 31st returns to the 31st. | The unique occurrence on `Invoice` makes reruns safe. | Workspace | `RecurringStatus`: `ACTIVE`, `PAUSED`, `ENDED` |
| `Quote` | An offer the client answers through a signed link. `number` is `QUO-YYYYMM-NNN`. `revision` counts content changes: a client can only accept the revision they were shown. An accepted quote becomes one invoice (`Invoice.quoteId` is unique). | `@@unique([organizationId, number])` | Workspace | `QuoteStatus`: `DRAFT`, `SENT`, `ACCEPTED`, `DECLINED`. A sent quote past `validUntil` is shown as expired |
| `TaxRate` | A tax of the workspace, in basis points. Archived, never deleted; documents copy the name and rate. | — | Workspace | `isDefault`, `archivedAt` |
| `NumberSequence` | The last number handed out per workspace, kind and month. Only ever incremented. | `@@id([scope, kind, period])` | Keyed by workspace id | — |
| `Client` | A customer record: contact details, tax ID, currency, language of its documents. | `@@unique([organizationId, email])`: one client per email in a workspace. Has invoices and templates. | Workspace + legacy `userId` | — |
| `InvoiceTemplate` | A reusable invoice body, used by `POST /api/invoices/templates/[id]/instantiate`. | Optional `clientId` → `Client` (`SetNull`). | Workspace + legacy `userId` | — |
| `ExpenseCategory` | What expenses are grouped by. Defaults have a `key` the UI translates (`lib/expenses/categories.ts`), own ones a `name`. Archived when in use, never deleted. | `@@unique([organizationId, key])` | Workspace | `archivedAt` |
| `Expense` | Money the workspace spent. `spentOn` is a DATE; `amountMinor` includes `taxMinor` (input tax). `createdById` has no foreign key. | `categoryId` → `ExpenseCategory` (`NoAction`), optional `clientId` → `Client` (`SetNull`) | Workspace | `source`: `manual`, `scan` |

How invoice status changes (`lib/invoices/ledger.ts`, `lib/invoices/service.ts`):
- `DRAFT` becomes `SENT` when it is issued or emailed. It never becomes a draft again.
- An open invoice (`SENT`, `UNPAID`, `OVERDUE`) becomes `PAID` when payments and credit notes cover the total, manual and online alike. Removing or fully refunding a payment makes it `UNPAID`. A partial refund leaves it `PAID`.
- `SENT` and `UNPAID` become `OVERDUE` after `dueAt`, when they are next read or listed.
- An open invoice without payments can be `VOID`. That is final.

### 4.5 Payments

| Model | Purpose | Key relationships / constraints | Ownership | Status / enum |
|---|---|---|---|---|
| `PaymentAttempt` | One checkout at a provider (`midtrans` or `stripe`). It stores an immutable amount/currency, stable provider IDs and an idempotency key. It expires after 30 minutes at Stripe and a day at Midtrans (`ATTEMPT_LIFETIME_MINUTES`, `lib/payments/lifecycle.ts`), and the provider is told the same time. `metadata` holds the latest provider payload plus server-written `duplicateSettlement` / `reviewRequired` markers. | `@@unique([provider, idempotencyKey])`, `@@unique([provider, providerOrderId])` | Via `Invoice` | `PaymentAttemptStatus`: `PENDING`, `AUTHORIZED`, `SETTLED`, `EXPIRED`, `CANCELLED`, `FAILED`, `REFUNDED` |
| `PaymentEvent` | Append-only history of provider webhooks. Used to deduplicate replays and to audit events that arrive out of order. | `@@unique([provider, providerEventId])` | Via `PaymentAttempt` | `PaymentEventType` (same values as the attempt status) |
| `Payment` | The settled-money ledger: `paidAmount`, cumulative `refundedAmount`, gateway IDs. Rows without a `gatewayProvider` were recorded by hand. | `@@unique([gatewayProvider, gatewayPaymentId])`. Optional `attemptId` (`SetNull`). Has receipts. | Via `Invoice` | `gatewayStatus` (provider string) |

### 4.6 Delivery & reminders

| Model | Purpose | Key relationships / constraints | Ownership | Status / enum |
|---|---|---|---|---|
| `InvoiceReminderRule` | A reminder policy: `offsetDays` relative to the due date (−365…365) and `channels` (`EMAIL`, `WHATSAPP`, `SLACK`). | Has occurrences. | Workspace | `enabled` flag |
| `InvoiceReminderOccurrence` | One scheduled reminder for one invoice and rule. `/api/cron/reminders` creates it, and the unique `occurrenceKey` keeps cron retries idempotent. `/api/cron/retention` deletes `SENT`/`FAILED`/`SKIPPED` occurrences scheduled more than 12 months ago, with their deliveries (cascade); pending ones are kept. | `@@unique(occurrenceKey)`. Has one delivery per channel. | Workspace | `status` (string), rolled up from its deliveries: `PENDING`, `RETRY`, `SENT`, `FAILED`, `SKIPPED` |
| `InvoiceReminderDelivery` | One row per channel, processed by `/api/cron/reminder-delivery`. `deliveredAt` and a later `FAILED` come from the provider's webhook; `redrives` counts "Send again". | `@@unique([occurrenceId, channel])` | Via occurrence | `InvoiceReminderDeliveryStatus`: `PENDING`, `PROCESSING`, `RETRY`, `SENT`, `FAILED`, `SKIPPED` |

| `Notification` | An event for one member. The text is made from `type` and `data` in the reader's language. Kept 90 days. | `@@unique([userId, key])`: publishing an event twice notifies once. | Workspace + `userId` | read or unread, by `readAt` |
| `AssistantMessage` | One question or answer of a member's conversation with the assistant. Clearing it erases the text and sets `clearedAt`; the row still counts for the daily limit. Kept 90 days. | Has at most one `AssistantAction`. | Workspace + `userId` | — |
| `AssistantAction` | A change the assistant proposed: `kind`, the checked `input`, and the `facts` shown to the member. Expires after 15 minutes. | `messageId` is unique. | Through its message | `PENDING` → `RUNNING` → `DONE` / `FAILED`, or `DISMISSED` |
| `WebhookEndpoint` | A customer's URL with its subscribed events and encrypted signing secrets (the previous one for 24 hours after a rotation). | Has deliveries. | Workspace | `enabled`, `disabledReason` (`failing`, `gone`, `creator_left`) |
| `WebhookDelivery` | The outbox: written in the transaction of the change, sent by `/api/cron/webhooks`. Kept 90 days once finished. | `@@unique([endpointId, eventId])` | Via endpoint | `WebhookDeliveryStatus`: `PENDING`, `SUCCEEDED`, `FAILED` |

Invoice email delivery (`POST /api/invoices/[id]/send-email`) has no table of its own. Attempts are appended to `Invoice.emailLog` (JSON) and `emailedAt` is set. A send is tried at most 4 times (`MAX_EMAIL_ATTEMPTS`, `lib/invoice-delivery.ts:21-22`).

### 4.7 Receipts

| Model | Purpose | Key relationships / constraints | Ownership | Status / enum |
|---|---|---|---|---|
| `Receipt` | Proof of payment for a `Payment`. `verifyToken` backs the public `/receipts/[id]/verify` page. Stores layout and stamp options. | `receiptNo` (`RCP-YYYYMM-NNNN`) is unique per workspace. Has an audit trail. | Via `Payment` | `ReceiptPosition`: `bottom_left`, `bottom_right`, `center` |
| `ReceiptAuditLog` | Receipt events (creation, verification) with actor and metadata. | → `Receipt` (cascade) | Via `Receipt` | `action` (string) |

### 4.8 Customer API

| Model | Purpose | Key relationships / constraints | Ownership | Status / enum |
|---|---|---|---|---|
| `ApiKey` | A credential for `/api/v1`. Only the short public `prefix` and a SHA-256 `secretHash` are stored. Scopes come from `lib/api-scopes.ts`. New keys default to read-only. | `prefix` is unique. `createdById` → `User`. | Workspace | Active / expired / revoked, implied by `expiresAt` and `revokedAt` |

Idempotency keys and rate-limit windows for `/api/v1` are kept in Upstash Redis, not PostgreSQL (see [API.md](./API.md)).

### 4.9 Platform & admin

| Model | Purpose | Ownership |
|---|---|---|
| `AuditLog` | The general audit trail: invoice, auth, workspace, payment, reminder and AI auto-action events. Columns: `tenantId`, `userId`, `action`, `entity`, `entityId`, `details` (JSONB), `ipAddress`. Written by `logAuditEvent()` in `lib/audit/auditLogger.ts`. Purged by `/api/cron/retention`: rows are deleted after 12 months and `ipAddress` is set to `null` after 90 days ([SECURITY.md](../SECURITY.md#retention-and-deletion)). | Tenant-tagged (`tenantId`). Users are attached with `SetNull` on delete. |
| `FeatureFlag` | Runtime toggles. `targetTenants` / `targetUsers` are JSON allowlists (`lib/feature-flags.ts`). | Global |
| `UptimeCheck` | Results from `/api/cron/uptime`: status code, latency, `UP`/`DOWN`. | Global |
| `CronLease` | One row per named scheduled job (`name` is the key, e.g. `retention`). A cron claims it with a conditional update that sets `claimedUntil` in the future only when it is null or past, so an overlapping invocation skips; it clears `claimedUntil` and sets `lastRunAt` when done. A crashed run blocks the next one only until `claimedUntil` passes. | Global |

### 4.10 AI agents

Global platform records. The agents can reach these tables, those of 4.11 and 4.12, and no others (`lib/ai/agent-db.ts`, [ai/governance.md](./ai/governance.md)).

| Model | Purpose | Status / enum |
|---|---|---|
| `OptimizationLog` | Recommendations of the optimizer per route, with the model's confidence and the policy verdict. `appliedAt` is when an operator marked it as done; `evaluatedAt` and `deltaImpact` (0.1 = 10% faster) are set once, when its effect was measured; `rollback` marks a withdrawn one. | `OptimizationStatus`: `PENDING`, `APPLIED`, `REJECTED`. `PolicyStatus`: `ALLOWED`, `REVIEW`, `BLOCKED` |
| `ExplanationLog` | Why a recommendation was made, as asked by an operator. | `PolicyStatus` |
| `AgentEventLog` | Every event of the agents (`traceId`, type, agent, payload). The only event store. Trust reports are deleted after 30 days. | `eventType` string (see `lib/ai/protocol.ts`) |
| `AiAutoAction` | Everything an agent changed by itself (`lib/ai/auto-actions.ts`): `agent`, `target` (`<kind>:<id>`), `evidence`, `previousState`, `newState`, and who last reverted or re-applied it. Rows without `previousState` come from versions that changed nothing. | `AutoActionType`: `WINNER_SELECTED`, `RECOMMENDATION_WITHDRAWN`; the others only on old rows. `AutoActionStatus`: `applied`, `reverted` |
| `AutonomyLoopState` | Single row (`id = "singleton"`): `paused` (defaults to `true`), `nextRunAt`, `lastRunAt`, `lastTelemetry` (the last trust score), `lastResult`, and the `claimedUntil` lease that keeps overlapping crons apart ([ai/autonomy.md](./ai/autonomy.md)). | — |

Unused and to be dropped in a later release, when no instance of an older release reads them: `AgentPriority`, `LearningProfile`, `RecoveryLog`, `GlobalContentSignal`, and `AutonomyLoopState.lastIntervalMs`, `lastConcurrency` and `lastSummary`.

### 4.11 Content experiments

Of the platform, not of a workspace: `organizationId` is empty on new rows.

| Model | Purpose | Status / enum |
|---|---|---|
| `ContentExperiment` | Compares versions of one text or publishing time, with an optional winning variant. | `ExperimentAxis`: `HOOK`, `CAPTION`, `CTA`, `SCHEDULE`. `ExperimentStatus`: `running`, `paused`, `stopped`, `completed` |
| `ContentVariant` | One version: `payload` and, when the model wrote it, `aiExplanation`. `@@unique([experimentId, variantKey])`. | — |
| `VariantMetric` | One reported result (impressions, clicks, conversions, dwell time). Totals are summed when read. | — |

### 4.12 Federation

| Model | Purpose | Ownership |
|---|---|---|
| `FederationMetrics` | One row each time a report was shared or accepted: participants, average, median and spread of the trust scores. | Deployment name (`tenantId`) |
| `FederationInboundEvent` | One row per report from a peer that passed every check: sender `tenantId`, `payload` (its five numbers), `eventTimestamp`, `receivedAt`. `signatureHash` is `@unique` and is the replay key, because the signature does not cover the event `id`. The latest row per sender within 30 days counts. No retention purge yet. | Deployment name (`tenantId`, the sender) |

### 4.13 Lifecycles

Only the transitions the code enforces are listed here.

**`PaymentAttemptStatus`.** `decidePaymentTransition()` in `lib/payments/lifecycle.ts` controls this. Webhooks run under a row lock on the attempt (`lockPaymentAttempt`, `lib/payments/locks.ts`).

| From | Allowed to |
|---|---|
| `PENDING` | `AUTHORIZED`, `SETTLED`, `EXPIRED`, `CANCELLED`, `FAILED` |
| `AUTHORIZED` | `SETTLED`, `EXPIRED`, `CANCELLED`, `FAILED` |
| `SETTLED` | `REFUNDED` |
| `EXPIRED`, `CANCELLED`, `FAILED` | `AUTHORIZED`, `SETTLED`: the provider's page can outlive the attempt, and money that arrives is always recorded |
| `REFUNDED` | none (terminal) |

- The same status arriving again is treated as a `duplicate`.
- A status of lower rank arriving after a later one is `ignore`d (out of order but harmless). Rank: `PENDING`/`EXPIRED`/`CANCELLED`/`FAILED` = 0, `AUTHORIZED` = 1, `SETTLED` = 2, `REFUNDED` = 3.
- Any other change is `invalid`. Example: `EXPIRED → REFUNDED`.
- Partial refunds keep the status at `REFUNDED` and increase `Payment.refundedAmount` up to `paidAmount` (`calculateRefundedAmount`).
- A refund that arrives before settlement is rejected with `409` on Midtrans (`app/api/payments/midtrans/notification/route.ts:323`).
- A provider settlement for an invoice that was already paid online, or is void, leaves the attempt `SETTLED`. It creates no `Payment` and records a `duplicateSettlement` marker so the money can be refunded.
- A gateway payment on an invoice that was marked paid by hand records the `Payment` with a `reviewRequired` marker.

**`InvoiceReminderDeliveryStatus`.** Controlled by `lib/reminders/deliver.ts`. Every update is a compare-and-set on the expected current status.

| From | To | Trigger |
|---|---|---|
| `PENDING`, `RETRY` | `PROCESSING` | Claimed by a worker when `nextAttemptAt` is due. Increments `attempts` and sets `claimedAt`. |
| `PROCESSING` | `SENT` | The provider accepted the message. |
| `PROCESSING` | `RETRY` | Retryable failure and `attempts < 5`. Backoff is 5 min, 15 min, 1 h, then 6 h (`RETRY_DELAYS_MS`). |
| `PROCESSING` | `FAILED` | Non-retryable failure, or the retry limit (`MAX_ATTEMPTS = 5`) is reached. |
| `PROCESSING` | `SKIPPED` | Invalid channel, the provider reported a skip, or the invoice became paid. |
| `PROCESSING` (claim older than 10 min) | `RETRY`, or `FAILED` if attempts are used up | Stale lease recovery (`LEASE_MS`). |
| `PROCESSING` | `SKIPPED` | The invoice was settled first (`errorCode: paid_invoice`). |
| `SENT` | `FAILED` | The provider reports a bounce or complaint afterwards. |
| `FAILED` | `PENDING` | A member asks to send it again. |

The dispatcher never claims `SENT`, `FAILED` or `SKIPPED` rows.

An occurrence's status is rolled up from its deliveries:
- `PENDING`/`RETRY` while any delivery is still active
- otherwise `FAILED` if any delivery failed
- otherwise `SENT` if any delivery was sent
- otherwise `SKIPPED`

A materialized occurrence counts as delivered only once one of its channel rows is `SENT`.

---

## 5. Useful Prisma CLI Commands

| Command | Description |
|---|---|
| `npx prisma validate` | Validates the syntax and structural integrity of `prisma/schema.prisma`. |
| `npx prisma generate` | Generates updated `@prisma/client` TypeScript types based on `prisma/schema.prisma`. `npm install` runs it too; `migrate dev` and `db push` do not. |
| `npx prisma migrate dev` | Creates and applies a new migration in local development. |
| `npx prisma migrate deploy` | Applies pending migrations to a staging/production database (the production `deploy` job runs it automatically; staging is manual; see [DEPLOYMENT.md](./DEPLOYMENT.md)). |
| `npx prisma migrate status` | Checks pending migrations against the connected database. |
| `npx prisma studio` | Launches an interactive web UI (`http://localhost:5555`) to view and edit database records. |
| `npm run db:seed` | Creates a demo account with a year of invoices, payments, expenses and quotes (`prisma/demo.ts`), once. On a database that is not on this machine it asks for `-- --password <password>`. |

Workspace/team migrations are additive and should be rehearsed on staging before enforcing non-null organization ownership:

- `20260813120000_workspace_rbac_foundation` provisions personal workspaces, memberships, and backfills business rows.
- `20260813130000_team_operations` adds invitations, encrypted notification endpoint metadata, reminder rules, and idempotent occurrences.
- `20260814110000_api_keys` adds workspace-scoped credentials for the `/api/v1` invoice/client API.

---

## 6. Development Best Practices

1. **Do Not Edit Applied Migrations**: Once a migration SQL file in `prisma/migrations/` is committed, do not modify it directly. Create a new migration instead.
2. **Always Use Environment Variables**: Never hardcode connection credentials in source files. Use `process.env.DATABASE_URL`.
3. **Validate Schema Before Commit**: Run `npx prisma validate` to confirm schema validity before submitting pull requests.
4. **Mock Prisma in Unit Tests**: Unit tests in `lib/__tests__/` use isolated mocks (`vi.mock('@/lib/db')`) so tests can execute without requiring an active database server.
