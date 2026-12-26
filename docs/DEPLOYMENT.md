# Deployment

How InvoSmart gets from a commit to production: the environments, the CI
release flow, database migrations, rollback and the scheduled jobs. It
describes what `.github/workflows/release.yml`, `vercel.json` and the scripts
do today. Points that are not automated, or not decided, are marked
**Open decision**.

Related: [runbooks/release-certification.md](runbooks/release-certification.md)
(staging evidence and provider contracts), [DATABASE.md](DATABASE.md)
(Prisma commands), [WORKSPACE_RBAC.md](WORKSPACE_RBAC.md) (workspace rollout),
[../SECURITY.md](../SECURITY.md) (secrets), [`.env.example`](../.env.example)
(every variable).

## Go-live checklist

Everything the owner does before the first customer, in this order. Values go
into **Vercel → Project → Settings → Environment Variables → Production**
unless the table says otherwise; a change needs a new deployment. What each
variable does is in [`.env.example`](../.env.example), and how the app behaves
without it in [INTEGRATIONS.md](INTEGRATIONS.md#summary). `$URL` is the public
address, for example `https://app.example.com`.

### 1. Required

| What | Where to get it | Where to put it | Check |
|---|---|---|---|
| PostgreSQL 16 or newer (tested with 16, 18 and 19) | A managed provider, in the same region as the Vercel functions (for Indonesia: Singapore). Turn on daily backups and restore one ([runbook](runbooks/backup-restore.md)) | `DATABASE_URL`: the pooled address with `?sslmode=verify-full` ([parameters](DATABASE.md#production-environment-configuration)). GitHub secret `PRODUCTION_DATABASE_URL`: the direct one | `curl $URL/api/health/ready` answers `200` with `"db":"ok"` |
| Vercel project | vercel.com, on a plan that allows cron jobs every minute (not Hobby) | GitHub environment `production`: see [Production prerequisites](#production-prerequisites) | The `deploy` job passes **Check deployment secrets** |
| Domain | Your registrar, then Vercel → Domains | `NEXTAUTH_URL=$URL` | `$URL` opens over HTTPS |
| Session secret | `openssl rand -base64 32` | `NEXTAUTH_SECRET` | Open `$URL/auth/register` right after the first deploy and create your account. Only the first account needs no invitation |
| Cron secret | `openssl rand -base64 32` | `CRON_SECRET` | `curl -H "Authorization: Bearer $CRON_SECRET" $URL/api/cron/reminders` answers `200`, without the header `401` |
| Workspace isolation | — | `WORKSPACE_AUTH_MODE=enforce`. A database with users from before workspaces needs the [backfill](WORKSPACE_RBAC.md#migration-sequence) first | Sign in; the workspace opens |
| Encryption key | `openssl rand -base64 32`. Keep a copy outside Vercel: without it, stored secrets are lost | `WORKSPACE_NOTIFICATION_ENCRYPTION_KEY` | **Account** offers two-step verification |
| Platform administrator | Sign in, open `$URL/api/auth/session`, copy `user.id` | `ADMIN_USER_IDS` | The menu shows the administration pages. From now on, whoever you invite to your workspace can create an account |
| Who can register | Leave empty: only people you, or the `ADMIN`s of your workspace, invite there. `open` lets anyone in ([details](../SECURITY.md#who-may-create-an-account)) | `REGISTRATION` | In a private window, `$URL/auth/register` says that accounts are by invitation |
| Company details | — | `COMPANY_LEGAL_NAME`, `COMPANY_ADDRESS`, `COMPANY_CONTACT_EMAIL` | `$URL/privacy` shows no highlighted placeholder for them |

### 2. Email, payments and shared limits

Without these the app runs, but it cannot email, take online payments, or share
rate limits between instances.

| What | Where to get it | Where to put it | Check |
|---|---|---|---|
| Resend | resend.com: verify your sending domain (SPF, DKIM), then create an API key | `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Invite a second address of yours and register with it: the confirmation arrives |
| Resend webhook | Resend → Webhooks: `$URL/api/webhooks/resend`, all email events | `RESEND_WEBHOOK_SECRET` | Send an invoice; it changes to delivered |
| Upstash Redis | upstash.com, or Vercel → Storage | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | The logs have no warning about process memory |
| Who takes online payments | Sign in, open `$URL/api/workspaces`, copy the `organizationId` of your business | `ONLINE_PAYMENT_WORKSPACE_IDS` | The logs have no warning that no workspace can take online payments |
| Midtrans | dashboard.midtrans.com → Settings → Access Keys. Sandbox first, then production | `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` | The page behind an invoice link offers payment |
| Midtrans notifications | Midtrans → Settings → Configuration → Payment Notification URL: `$URL/api/payments/midtrans/notification` | — | Pay a sandbox invoice; it becomes paid. Then test a partial refund and a cancelled card payment, which only the provider stub has covered |
| Stripe | dashboard.stripe.com → Developers → API keys. Test mode first | `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | A USD invoice link offers payment |
| Stripe webhook | Stripe → Webhooks: `$URL/api/payments/stripe/webhook` with `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`, `charge.dispute.created` | `STRIPE_WEBHOOK_SECRET` | Pay in test mode; the invoice becomes paid |

> **Online payments are for your own business.** There is one Midtrans and one
> Stripe account for the whole deployment, so the money of every online payment
> arrives there. Everyone with an account has a workspace of their own, so only
> those in `ONLINE_PAYMENT_WORKSPACE_IDS` take online payments; others record
> payments by hand. Listing the workspace of another business means collecting money for it,
> which needs a payout process and may need a licence.

### 3. Optional

| What | Where to get it | Where to put it | Check |
|---|---|---|---|
| AI features | Google AI Studio or platform.openai.com. Set a spending limit there | `GEMINI_API_KEY` or `OPENAI_API_KEY` (both: failover); `AI_ASSISTANT_DAILY_LIMIT` | Ask the assistant a question |
| Google sign-in | Google Cloud Console → Credentials → OAuth client, redirect address `$URL/api/auth/callback/google` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | The sign-in page offers Google |
| WhatsApp reminders | Meta Business: a WhatsApp number, a system user token, and the approved template in both languages ([texts](INTEGRATIONS.md#whatsapp)) | `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_REMINDER_TEMPLATE` | Send one to your own number. This has never run against a real account |
| WhatsApp webhook | Meta → WhatsApp → Configuration: `$URL/api/webhooks/whatsapp`, field `messages` | `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | Meta accepts the address |
| Error tracking | sentry.io, a Next.js project | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ENV=production`, `NEXT_PUBLIC_SENTRY_ENV=production` | The release shows up in Sentry |
| Product analytics | posthog.com | `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | Events arrive after you accept analytics |
| Page speed and AI agents | PostHog → personal API key with only "Query Read", and the project number | `POSTHOG_API_KEY`, `POSTHOG_PROJECT_ID`, `POSTHOG_API_HOST`; the agents also need [their switches](#enabling-the-autonomy-loop) | `/devtools/perf` shows pages. This has never run against a real account |
| Alerts for you | A Slack or Discord incoming webhook | `SLACK_WEBHOOK_URL`, `DISCORD_WEBHOOK_URL` | The next uptime alert arrives |

### 4. Decisions and texts

1. **Tax.** New Indonesian workspaces start with PPN 11%, which each workspace
   can change. Have a tax adviser confirm the rate and how it is shown.
2. **Legal texts.** Follow [Company details and legal texts](#company-details-and-legal-texts).
3. **Retention.** The privacy policy promises deletion periods, which hold only
   once `RETENTION_ENABLED=true`. Follow
   [Enabling the retention purge](#enabling-the-retention-purge).
4. **Company logo.** `scripts/generate-brand-images.mjs` made the icons; replace
   them if you have a logo.

### 5. The release itself

1. Rehearse the migrations on a copy of the production database
   ([Database migrations](#database-migrations)).
2. Run `staging-certification` with sandbox keys
   ([runbook](runbooks/release-certification.md)).
3. Merge to `main`. The workflow releases, migrates and deploys.
4. Go through [After every production deploy](#after-every-production-deploy).
5. On a phone: create an invoice, send it to yourself, pay it as your client
   would with a small real amount, refund it. Then invite a second address of
   yours, register with it and join.

## Environments

| Environment | Runs on | Database | Configuration |
|---|---|---|---|
| Local, one command | `npm run local` (port 1234), Node 26 (`.nvmrc`) | PGlite in `.local/db`, migrated and filled with demo data | `.env` made from `.env.example` with new secrets |
| Local, own database | `npm run dev` (port 1234) | Your PostgreSQL via `DATABASE_URL`; `npx prisma migrate dev` | `.env` copied from `.env.example` |
| E2E / CI | `next start` on an `npm run e2e:build` build, started by `playwright.config.ts` | In-memory PGlite (`npm run e2e:db`) | Fixed values from the e2e harness; no `.env`, no provider accounts. See [E2E_TESTING.md](E2E_TESTING.md) |
| Staging | A Vercel deployment at the URL in the `STAGING_NEXTAUTH_URL` secret | Staging PostgreSQL (`STAGING_DATABASE_URL`) | GitHub environment `staging` (`STAGING_*` secrets) for CI checks; the Vercel project's environment variables for the app itself |
| Production | Vercel, deployed by the `deploy` job | Managed PostgreSQL; migrated by the `deploy` job | Vercel project environment variables for the app; GitHub environment `production` (`PRODUCTION_DATABASE_URL`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, created by the repository owner; see [Production prerequisites](#production-prerequisites)) for the `deploy` job |

> **Open decision / verify:** the workflows never deploy to staging; `deploy`
> only runs `vercel deploy --prod`. How the staging deployment is created
> (Vercel preview of a branch, a separate project, or manual) is not
> recorded anywhere in the repo. Document it here once confirmed.

Production must set every variable marked required in `.env.example`, plus:

- `WORKSPACE_AUTH_MODE=enforce` (after the backfill; see [Workspace auth mode](#workspace-auth-mode))
- `ADMIN_USER_IDS`
- `CRON_SECRET`
- `WORKSPACE_NOTIFICATION_ENCRYPTION_KEY` (plus `WORKSPACE_NOTIFICATION_ENCRYPTION_KEYRING` during a rotation, and `WORKSPACE_NOTIFICATION_ENCRYPTION_V2_WRITE=true` once v2 writes are enabled; see [Rotating the notification key](#rotating-the-notification-key))
- the Stripe, Midtrans and Resend keys and webhook secrets
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, so rate limits and `/api/v1` idempotency hold across instances

`INVOSMART_E2E_PROVIDER_BASE_URL` must never be set outside the e2e suite.

### Rotating the notification key

`WORKSPACE_NOTIFICATION_ENCRYPTION_KEY` encrypts workspace Slack webhook URLs
and two-factor secrets.
The formats, the one-time enablement of v2 writes and the rotation runbook are
in [SECURITY.md](../SECURITY.md#notification-key-rotation). The deploy-side
steps:

1. Once (before the first rotation): after a release with the v2 reader is
   live and Slack delivery is verified, set
   `WORKSPACE_NOTIFICATION_ENCRYPTION_V2_WRITE=true` and redeploy. From then
   on, rolling back to a build without the v2 reader is unsafe.
2. In the Vercel production environment, set the new key as
   `WORKSPACE_NOTIFICATION_ENCRYPTION_KEY` and put the old key in
   `WORKSPACE_NOTIFICATION_ENCRYPTION_KEYRING`. Deploy.
3. From a trusted machine, with the production `DATABASE_URL` and the same
   three key variables exported, run `npm run secrets:reencrypt` (dry run),
   then `npm run secrets:reencrypt -- --apply`. Run it on staging first.
4. On the next deploy, remove the old key from
   `WORKSPACE_NOTIFICATION_ENCRYPTION_KEYRING`.

Recommended cadence: quarterly.

## Release flow

All of this is in `.github/workflows/release.yml`.

| Trigger | Jobs that run |
|---|---|
| Pull request to `main` | `build-and-test`, `e2e-smoke` |
| Push to `main` | `build-and-test`, `e2e-smoke`, then `release`; when `release` publishes a version, `deploy`, then `post-deploy-tests` |
| Manual dispatch with `run_staging_certification: true` | `build-and-test`, `e2e-smoke`, `staging-certification` |
| Manual dispatch from `main` with `deploy_ref: vX.Y.Z` | `build-and-test`, `e2e-smoke`, then `deploy` of that tag (see [Deploying an existing tag](#deploying-an-existing-tag)) |

A manual dispatch with neither input set runs only the two gates and deploys
nothing.

A separate nightly workflow (`.github/workflows/e2e-full.yml`, 19:30 UTC)
runs the full Playwright tier; it does not deploy.

On a push to `main` the job graph is:

```
build-and-test ─┐
                ├─> release ─> deploy ─> post-deploy-tests
e2e-smoke ──────┘
```

Pushing a `v*` tag no longer triggers anything: the workflow has no tag
trigger, and tags created by the `release` job with `GITHUB_TOKEN` would not
start a workflow anyway. That is why `deploy` is chained after `release` in
the same run.

**`build-and-test`** (Node 26) runs, in order:

1. `npm ci` and `prisma generate`
2. `npm run release:check`
3. `prisma validate`
4. `npm run lint`
5. `npm run docs:env-check`, `npm run docs:route-check`, `npm run docs:link-check`
   and `npm run test:doc-checks` (tests for the two docs check scripts)
6. `npm run typecheck`, `npm run typecheck:tests` and `npm run typecheck:e2e`
7. `npm run test:coverage`: the unit and integration tests (PGlite), with coverage thresholds
8. `npm run test:integration` again on PostgreSQL 18
9. `npm run build`

It uploads `QA-report/` and `test-results/` as evidence.

**`e2e-smoke`** builds with `npm run e2e:build`, runs
`scripts/e2e-coverage-check.mjs`, then `npm run test:e2e:smoke` with
`E2E_WORKSPACE_AUTH_MODE=enforce`.

**`release`** runs only on pushes to `main`, after both jobs above pass, and
is the only job with write permissions (`contents: write`; the workflow
default is `contents: read`). It runs in the
concurrency group `release`, so two pushes never release at the same time.
See [Versioning and tags](#versioning-and-tags). Its outputs `published` and
`version` decide whether the rest of the chain runs.

**`deploy`** runs in the `production` environment when `release` published a
version (`needs.release.outputs.published == 'true'`), or on a manual
dispatch with `deploy_ref` (see [Deploying an existing tag](#deploying-an-existing-tag)).
In order, it:

1. resolves the tag to deploy (the new release tag, or `deploy_ref`) and
   rejects anything that is not `vX.Y.Z`;
2. checks out that tag (the release commit, which carries the bumped
   `package.json` and `CHANGELOG.md`) and fails unless the tag exists and is
   reachable from `main`;
3. runs `npm ci` and `prisma generate`;
4. **Check deployment secrets**: fails, before anything touches production,
   when any of `PRODUCTION_DATABASE_URL`, `VERCEL_TOKEN`, `VERCEL_ORG_ID` or
   `VERCEL_PROJECT_ID` is empty, naming the missing secrets (never values);
5. runs `npm run build` as a gate, so a build failure stops the job before
   any migration;
6. applies database migrations with `prisma migrate deploy` (see
   [Database migrations](#database-migrations));
7. runs `npx --yes vercel@69.10.0 deploy --prod --token=$VERCEL_TOKEN` with
   `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` in the environment. They select the
   Vercel project, since `.vercel/` is gitignored and the checkout is not
   linked. The CLI version is pinned so a new Vercel CLI release cannot
   change the deploy unannounced; bump it deliberately.
8. runs `npm run db:reconcile -- --apply`. The previous release keeps serving
   between the migration and the end of the deploy; this records payments it
   wrote in a way the new one does not expect (`lib/invoices/reconcile.ts`) and
   does nothing otherwise. Run it by hand after a rollback, too.

Vercel builds the deployment itself, using the project's environment
variables, not the CI build.

**`post-deploy-tests`** (environment `staging`) runs after `deploy`, under the
same `published` condition, and the `@staging` Playwright
tier against `STAGING_NEXTAUTH_URL`, **not** against the production URL the
`deploy` job just published. The `@staging` specs write data and need sandbox
provider keys.

**`staging-certification`** (manual dispatch only) runs
`npm run release:certify` with the staging database and sandbox provider
secrets, then the `@staging` tier. `release:certify` checks
`prisma migrate status` and fails on pending or failed migrations.

### Versioning and tags

`.releaserc.json` configures semantic-release on `main` (tag format
`v${version}`). The `release` job runs it on every push to `main`:

- Commit messages decide the version: `fix:` → patch, `feat:` → minor, a
  `BREAKING CHANGE` footer → major. A push with only `chore:`, `docs:`, `ci:`,
  `test:` and similar commits publishes nothing (`published=false`) and
  therefore does not deploy.
- When a version is published, semantic-release updates `CHANGELOG.md`, bumps
  `version` in `package.json` and `package-lock.json` (`@semantic-release/npm`
  with `npmPublish: false`; nothing goes to the npm registry), commits them as
  `chore(release): X.Y.Z`, tags that commit `vX.Y.Z`, pushes both and creates a
  GitHub Release.
- The job first checks for a `v[0-9]*` tag reachable from `HEAD`. Without one it
  logs the warning "no v* base tag reachable from HEAD, skipping release" and
  sets `published=false`, so semantic-release never falls back to publishing
  `v1.0.0`.
- `.releaserc.json` sets `successComment`, `failComment` and
  `releasedLabels` to `false` on `@semantic-release/github`: no comments or
  labels on released issues and PRs, and no failure issues. The tag is
  pushed before that plugin's `success` step, so a failure there would mark
  the job failed and skip `deploy` for a release that is already tagged.
  The GitHub Release itself is still created.
- `GITHUB_TOKEN` is enough to push the release commit and tag because `main`
  is not branch-protected. If branch protection is enabled later, the
  `release` job fails until `github-actions` gets a bypass or the job uses a
  PAT.

Tags start at `v1.2.0`: the base tag sits on `4355721` (Phase 2, 2026-08-12)
and is pushed by hand once, after the release workflow above is on `main`
(until it exists, `release` is a no-op). The first `feat:` or `fix:` push
after it publishes `v1.3.0`, which rolls up everything since v1.2.0.

Production deploys happen **only** through `release.yml`. The Vercel Git
integration is not connected (no Vercel deployments or commit statuses on
`main` as of 2026-10-16), and `vercel.json` sets
`git.deploymentEnabled.main` to `false` as a guard in case it is ever
connected. To ship a release whose `deploy` never ran, use
[Deploying an existing tag](#deploying-an-existing-tag). The last-resort
escape hatch is `vercel deploy --prod` by hand from a checkout of the tag to
ship (see [Rollback](#rollback)); apply its migrations first.

### Production prerequisites

Nothing in this repository creates GitHub environments or secrets, and the
repository has none today. Before the first automated deploy, the
repository owner sets these up in **Settings → Environments**:

**`production`** (used by `deploy`):

| Setting | Value |
|---|---|
| Deployment branches and tags | **Selected branches: `main` only**. The push path runs on `main`, and a `deploy_ref` dispatch must be started from `main` |
| Required reviewers | None, so deploys stay fully automatic |
| Secret `PRODUCTION_DATABASE_URL` | The **direct (non-pooled)** PostgreSQL connection string, ending in `?sslmode=require&sslaccept=strict` (see [Database migrations](#database-migrations)) |
| Secret `VERCEL_TOKEN` | A Vercel access token with access to the project's team |
| Secret `VERCEL_ORG_ID` | The Vercel team (or personal account) ID. `vercel link` writes it to `.vercel/project.json` as `orgId` |
| Secret `VERCEL_PROJECT_ID` | The Vercel project ID (`projectId` in `.vercel/project.json`, or the project's **Settings → General**) |

Until all four secrets exist, `deploy` stops at **Check deployment secrets**
with the list of missing names, before any migration or deploy.

**`staging`** (used by `post-deploy-tests` after every deploy, and by
`staging-certification`):

| Kind | Name | Used by |
|---|---|---|
| Secret | `STAGING_NEXTAUTH_URL` (base URL of the staging deployment) | both |
| Secret | `E2E_STAGING_USER_EMAIL`, `E2E_STAGING_USER_PASSWORD` | both |
| Secret | `E2E_STAGING_SLACK_WEBHOOK_URL` | both |
| Secret | `STAGING_CRON_SECRET` | both |
| Variable | `E2E_STAGING_INBOX` | both |
| Secret | `STAGING_DATABASE_URL`, `STAGING_NEXTAUTH_SECRET`, `STAGING_STRIPE_SECRET_KEY`, `STAGING_STRIPE_WEBHOOK_SECRET`, `STAGING_STRIPE_PUBLISHABLE_KEY`, `STAGING_MIDTRANS_SERVER_KEY`, `STAGING_MIDTRANS_CLIENT_KEY`, `STAGING_RESEND_API_KEY`, `STAGING_RESEND_FROM_EMAIL`, `STAGING_RESEND_WEBHOOK_SECRET` | `staging-certification` only |

The staging deployment itself also needs `ONLINE_PAYMENT_WORKSPACE_IDS=*` with
sandbox keys, because the tests pay invoices of workspaces they create.

Without the `staging` secrets, `post-deploy-tests` fails after a successful
production deploy; production is already live at that point.

### Company details and legal texts

The public privacy policy (`/privacy`) and terms (`/terms`) are drafts and say
so at the top. Before offering the service to customers:

1. Set `COMPANY_LEGAL_NAME`, `COMPANY_ADDRESS` and `COMPANY_CONTACT_EMAIL`.
2. Have a lawyer review both texts (`lib/legal/privacy.ts`, `lib/legal/terms.ts`,
   each in English and Indonesian) and complete every highlighted
   `[placeholder]`: hosting and database provider, data transfers, who receives
   online payments, liability, disputes.
3. Enable the [retention purge](#enabling-the-retention-purge): the policy
   promises its periods.
4. Change `LEGAL_UPDATED_AT` in `lib/legal/document.ts` and remove the draft
   notice from `components/site/LegalPage.tsx`.

### Deploying an existing tag

Use this when a version was tagged but not deployed (the `deploy` job was
skipped, or the run was lost), or to redeploy a released tag:

1. **Actions → Release Build & Deploy → Run workflow**.
2. **Use workflow from: `main`**. Any other branch fails the tag check, and
   the `production` environment only admits `main`.
3. Set `deploy_ref` to an existing tag, for example `v1.3.0`. Leave
   `run_staging_certification` off unless you also want that job.

The run executes `build-and-test` and `e2e-smoke` on `main`, then `deploy`
for the tag. `deploy` waits for the gates but does not depend on their
result: it deploys the tag, which was gated when it was released, and
rebuilds it before migrating. It rejects a `deploy_ref` that is not of the
form `vX.Y.Z`, does not exist, or is not reachable from `main`. The
`deploy` steps are the same as on the push path, including `prisma migrate
deploy`. `post-deploy-tests` does not run on this path.

**When `deploy` fails** (a missing secret added afterwards, a Vercel or
database outage), open the failed run and use **Re-run failed jobs**. It
re-runs `deploy` (and `post-deploy-tests`, which depends on it) with the
same `release` outputs and does not release again. `prisma migrate deploy`
only applies pending migrations, so re-running it after a migration already
succeeded is safe. If the run is too old to re-run, use the dispatch above.
If `release` itself failed after pushing the tag, re-running it publishes
nothing (the tag already exists), so `deploy` stays skipped; use the
dispatch above with that tag.

## Database migrations

Migrations live in `prisma/migrations/` and are applied with
`npx prisma migrate deploy`. The `deploy` job in `release.yml` runs it
automatically, before the build and before `vercel deploy --prod`:

1. **Check deployment secrets** fails the job, naming the missing secrets,
   when `PRODUCTION_DATABASE_URL` or any of the Vercel secrets is empty.
2. **Build** runs next, so a build failure stops the job before any
   migration.
3. **Apply database migrations** first registers the database host from
   `PRODUCTION_DATABASE_URL` as a log mask (the repository is public and
   Prisma prints the host in its output and connection errors), then runs
   `npx --no-install prisma migrate status` (informational, never fails the
   step) and `npx --no-install prisma migrate deploy` with
   `DATABASE_URL=${{ secrets.PRODUCTION_DATABASE_URL }}`. A failed migration
   fails the job, so `vercel deploy` never runs against an unmigrated schema.

The job runs in the `production` GitHub environment (deployment branches
limited to `main`, no required reviewers, so deploys stay automatic) and in
the concurrency group `production-deploy`
with `cancel-in-progress: false`, so two deploys never run `migrate deploy`
in parallel. `vercel.json` sets `git.deploymentEnabled.main` to `false`, so a
Vercel Git integration, if one is ever connected, cannot deploy `main` ahead of
the migrations this job runs.

> **Before the first automated deploy, the repository owner must create the
> `production` GitHub environment and its four secrets** (see
> [Production prerequisites](#production-prerequisites)). Without them the
> `deploy` job stops at the secret check.
> `PRODUCTION_DATABASE_URL` must be the **direct (non-pooled) connection string**:
> `prisma.config.ts` passes this URL to the Prisma CLI, which uses it for DDL,
> and a PgBouncer or transaction-pooled URL breaks the advisory lock that
> `migrate deploy` takes (see [DATABASE.md](DATABASE.md#32-production-migration-execution-npx-prisma-migrate-deploy)).

The `db:reconcile` step of the same job uses this URL too, through node-postgres.
With a provider that signs with its own authority (Supabase, AWS RDS), end it in
`?uselibpqcompat=true&sslmode=require` instead: both tools then encrypt the
connection without checking the certificate.

Procedure for a release that contains migrations:

1. Rehearse on staging: run `npx prisma migrate deploy` against the staging
   database, then dispatch `staging-certification`, which must report no
   pending or failed migrations
   ([runbooks/release-certification.md](runbooks/release-certification.md#database-and-deployment)).
2. Merge to `main` with a `feat:` or `fix:` commit. The `deploy` job builds,
   applies the migrations to production, then deploys the new code against
   the migrated schema.

This order is safe only because migrations are additive (new tables, nullable
columns, indexes), so the running old version keeps working against the new
schema while the deploy is in progress. For a change that removes or tightens
something (drop a column, make a column non-null), use expand and contract:

1. Ship an additive migration and code that works with both shapes.
2. Backfill and verify.
3. Ship the contracting migration in a later release, after no deployed
   version depends on the old shape.

The workspace rollout in [WORKSPACE_RBAC.md](WORKSPACE_RBAC.md#migration-sequence)
is the worked example. Payment-lifecycle migration notes are in
[DATABASE.md](DATABASE.md).

**Manual fallback.** If the pipeline cannot run (for example the secret is
missing or GitHub Actions is down), an operator can apply migrations by hand:
`DATABASE_URL=<production direct URL> npx prisma migrate deploy`, then
`npx prisma migrate status` to confirm nothing is pending, and only then
deploy the code.

## Rollback

**Application.** Roll back by promoting the previous production deployment in
the Vercel dashboard (instant; no rebuild), or by checking out the previous
`v*` tag and running `npx --yes vercel@69.10.0 deploy --prod` by hand (with
`VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` set, or after `vercel link`). Pushing or re-pushing
a tag does not deploy anything. Vercel environment variables are not versioned with
the deployment, so revert any env change separately.

**Database.** Prisma has no down-migrations. Do not roll a migration back by
hand in production. Instead:

- Leave additive changes in place. The previous application version ignores
  new tables and columns, so an app-only rollback is enough.
- Fix a bad migration forward with a new migration.
- If data was damaged, restore from the provider's backups. See
  [runbooks/backup-restore.md](runbooks/backup-restore.md) for the restore
  and verification steps.

> **Open decision:** the backup schedule, retention and a tested restore
> procedure for the production database are not documented. They depend on
> the managed PostgreSQL provider.

### Workspace auth mode

`WORKSPACE_AUTH_MODE` is the switch for the workspace model:

- `compat`: falls back to user-owned rows when a membership is missing.
- `enforce`: fails closed.

Moving from `enforce` back to `compat` is the documented rollback while the
compatibility window is open
([WORKSPACE_RBAC.md](WORKSPACE_RBAC.md#migration-sequence)). Change it in the
Vercel environment variables and redeploy.

## Scheduled jobs

`vercel.json` runs seven crons: webhooks every minute, five every 5 minutes, and
the retention purge daily at 03:00 UTC. Vercel calls them with `GET` and
`Authorization: Bearer $CRON_SECRET`, which `lib/cron-auth.ts` requires in
production; without `CRON_SECRET` they return `503`.

| Path | What it does | Failure signals |
|---|---|---|
| `/api/cron/uptime` | `runUptimeChecks()` (`lib/monitoring/uptime.ts`) probes `UPTIME_MONITORED_ENDPOINTS` with a 5 s timeout (default when unset: `/api/health?db=1`, a health check with a database ping; relative entries resolve against `NEXT_PUBLIC_APP_URL`, then `NEXTAUTH_URL`, then `https://$VERCEL_URL`, so the deployed host is probed; absolute URLs are used as is), stores `UptimeCheck` rows, and sends a Slack/Discord alert for endpoints that are down | `500` from the route; gaps in `UptimeCheck` rows; the admin uptime page |
| `/api/cron/reminders` | Marks invoices past their due date `OVERDUE` (with notification and webhook), then creates the reminders that are due (`lib/reminders/schedule.ts`): 09:00 in the workspace's time zone. A unique `occurrenceKey` makes reruns idempotent. After downtime the last 7 days are caught up, with one reminder per invoice | `500` from the route; no new `InvoiceReminderOccurrence` rows |
| `/api/cron/reminder-delivery` | `dispatchReminders()` (`lib/reminders/deliver.ts`) sends due reminders by email, WhatsApp or Slack, retries after 5 min, 15 min, 1 h and 6 h, and takes back what a crashed worker held for more than 10 minutes. [Runbook](./runbooks/reminder-delivery.md) | `500` from the route; failed reminders on `/app/reminders`, each with a notification |
| `/api/cron/webhooks` (every minute) | `dispatchWebhooks()` (`lib/webhooks/dispatch.ts`) sends due webhook deliveries to customers for up to 45 seconds, taking turns between workspaces | `500` from the route; `WebhookDelivery` rows that stay `PENDING` past `nextAttemptAt` |
| `/api/cron/recurring-invoices` | `runRecurringInvoices()` (`lib/recurring/run.ts`) creates the invoices that are due on or before today in each workspace's time zone, then emails those of schedules with automatic sending. A row lock and a unique key per occurrence make overlapping runs safe. After downtime it catches up every missed date, at most 12 per schedule and run | `500` from the route; `failed` or `sendFailed` above 0 in the response; "Needs attention" on `/app/invoices/recurring` |
| `/api/cron/autonomy` | `runScheduledTick()` (`lib/ai/loop.ts`) measures finished changes, withdraws harmful ones, completes decided experiments and records the trust score. Everything it changes is recorded and can be reverted on `/app/admin/auto-actions`; it cannot reach customer data. Answers `skipped:"disabled"` unless `ENABLE_AI_AUTONOMY=true`, `skipped:"paused"` until a platform admin resumes it (see [Enabling the autonomy loop](#enabling-the-autonomy-loop)), `skipped:"not_due"` within five minutes of the last run and `skipped:"locked"` while another run holds the lease. `?force=1` runs it before it is due. [docs/ai/autonomy.md](./ai/autonomy.md) | `500` from the route; "Last run" on `/devtools/ai-autonomy` stops advancing while the loop is resumed |
| `/api/cron/retention` (daily, `0 3 * * *`) | `runRetentionPurge()` (`lib/retention/purge.ts`) deletes `AuditLog` rows older than 12 months, nulls `AuditLog.ipAddress` older than 90 days, deletes `SENT`/`FAILED`/`SKIPPED` reminder occurrences (with their deliveries) scheduled more than 12 months ago, and deletes notifications and finished webhook deliveries older than 90 days, in id batches (`RETENTION_BATCH_SIZE` x `RETENTION_MAX_BATCHES` per step). Payments, invoices and receipts are never touched. Returns `skipped:"disabled"` until `RETENTION_ENABLED=true`, `skipped:"locked"` while another run holds the `CronLease`, and `500` for an invalid `RETENTION_*` configuration. Policy: [SECURITY.md](../SECURITY.md#retention-and-deletion) | `500` from the route; `truncated:true` in the response or audit details (more rows than one run's cap; the next run continues); no new `RETENTION_PURGE` audit row in a day |

Vercel shows cron invocations and their status codes in the project's
**Cron Jobs** page.

### Enabling the autonomy loop

The agents are off by default, and the loop starts paused as well: until both
are changed the cron answers `{"skipped":"disabled"}` or `{"skipped":"paused"}`.

1. Set `ENABLE_AI_AUTONOMY=true` and the agents to run: `ENABLE_AI_LEARNING`
   (needs PostHog) and `ENABLE_AI_OPTIMIZER`. Redeploy.
2. Sign in as a platform admin (`ADMIN_USER_IDS`), open `/devtools/ai-autonomy`
   and press **Resume**.
3. Press **Run now**, or wait five minutes, and check "Last run" and its result.

**Pause** on the same page stops the loop for every instance.

A deployment that ran agents before 2026-12-24 without setting the switches must
set them now: an unset switch used to mean on.

### Enabling the retention purge

Deletes are irreversible, so the first run is gated. The 12-month and 90-day
periods are the product decision; `RETENTION_ENABLED` is only a first-run
safety gate.

1. Deploy with `RETENTION_ENABLED` unset. The daily cron answers
   `{"skipped":"disabled"}` and writes nothing.
2. Run a dry run and review the counts (`auditLogsDeleted`,
   `ipAddressesCleared`, `reminderOccurrencesDeleted`):
   `curl -H "Authorization: Bearer $CRON_SECRET" "$URL/api/cron/retention?dryRun=1"`
3. Set `RETENTION_ENABLED=true` in the Vercel environment and redeploy.
4. After the next 03:00 UTC run, check its `RETENTION_PURGE` audit row
   (`entity` `Retention`, counts in `details`). `truncated: true` means the
   backlog is larger than one run's cap; later runs continue it.

To pause purging, unset `RETENTION_ENABLED` (or set `RETENTION_DRY_RUN=true`)
and redeploy.

If reminders are not arriving, rows are stuck in `PROCESSING` or deliveries
keep failing, follow [runbooks/reminder-delivery.md](runbooks/reminder-delivery.md).
For what each failure signal feeds into, see
[OBSERVABILITY.md](OBSERVABILITY.md).

## After every production deploy

1. In the `deploy` job log, check that the Vercel URL was printed, then open
   it and sign in.
2. Run `curl -i -H "Authorization: Bearer $CRON_SECRET" "$PROD_URL/api/cron/uptime"`.
   It must not return `401`. The same request with the secret in the query
   string instead of the header must return `401`.
3. Check `GET /api/health/ready` returns `200` with `checks.db: "ok"`
   (`/api/health/live` does not touch the database).
4. Check the Sentry release for new errors.
5. If the release touched payments or email, run the relevant rows of the
   provider contract matrices in
   [runbooks/release-certification.md](runbooks/release-certification.md).
   Run them against staging, never against production with real money.
6. Confirm `npx prisma migrate status` against production reports nothing
   pending.
