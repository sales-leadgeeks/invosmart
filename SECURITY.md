# Security

This is the security baseline for InvoSmart: how users and API clients are
authenticated, how requests are protected, how secrets are handled, what
personal data the system holds, and what is written to the audit log. It
describes the shipped code; every section names the file that enforces it.
When this document and the code disagree, the code is the behaviour and this
document is the bug.

Related documents:

- [docs/WORKSPACE_RBAC.md](docs/WORKSPACE_RBAC.md): workspace roles, the permission matrix and the platform-admin model (canonical for authorization).
- [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md): per-provider signature checks, retries and failure behaviour.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): environments, secrets per environment, release and rollback.
- [`.env.example`](.env.example): every configuration variable (canonical env reference).

## Reporting a vulnerability

Report vulnerabilities privately through a GitHub security advisory on
[noah-isme/invosmart](https://github.com/noah-isme/invosmart/security/advisories/new).
Do not open a public issue, pull request or discussion for a suspected
vulnerability, and do not include live credentials or customer data in the
report.

> **Open decision:** response-time targets and a disclosure window are not
> defined yet.

## Authentication

Configuration: `server/auth.ts` (NextAuth). Account rules: `lib/auth/`.

- **Sessions** are signed JWTs (`session: { strategy: "jwt" }`, signed with
  `NEXTAUTH_SECRET`); there is no session table. Each token carries the
  account's `sessionVersion`, and the server compares it with the database every
  time it reads a session (`refreshToken` in `lib/auth/session.ts`). A password
  change, a password reset and "sign out everywhere" raise the version, so every
  older token stops working **with its next request**. The middleware runs
  without a database and only checks the signature; the app layout, every page
  and every API route make the full check. When the database does not answer,
  the request counts as signed out but the cookie is kept. Rotating
  `NEXTAUTH_SECRET` also signs every user out.
- **Email and password** (Credentials provider): passwords are hashed with
  bcrypt, cost 10 (`lib/hash.ts`). A new password needs 10 characters and at
  most 72 bytes, because bcrypt ignores the rest (`NewPasswordSchema` in
  `lib/schemas.ts`). Signing in does not apply that rule, so accounts with older
  passwords keep working.
- **Google OAuth** is enabled only when `GOOGLE_CLIENT_ID` and
  `GOOGLE_CLIENT_SECRET` are both set. Sign-in fails closed unless Google
  asserts `email_verified: true`, and a Google login is refused when a password
  account already owns that email (`handleGoogleSignIn`). A Google account has a
  confirmed address and no password; its password, address and two-step
  verification are managed at Google. Error codes on `/auth/login?error=` are
  fixed strings; raw error messages never reach the URL.
- **Route protection**: `middleware.ts` requires a session token for `/app/*`.
  API routes check the session themselves.
- Sign-ins, failures and account changes are written to the audit log (see
  [Audit logging](#audit-logging)). `/app/profile` shows the last sign-ins.

### Who may create an account

Registration takes an invitation unless `REGISTRATION=open`
(`lib/auth/registration.ts`):

- **With a password**: the link of an open invitation, and the address it is for.
  The address alone is not enough, because it is only typed in. A refusal comes
  before the address is looked up, so it is the same for one that has an account.
- **With Google**: an open invitation for that address, which Google confirms.
  Without one the sign-in is refused and no account is created. People who have
  an account sign in as before.
- **Only invitations to a workspace that a platform administrator owns count**
  (`ADMIN_USER_IDS`). Everyone owns a workspace and can invite to it, so
  otherwise each invited person could let in anybody. The members of the
  administrator's workspace with the role `ADMIN` can invite new people too.
  Other workspaces can only invite people who already have an account, and their
  members page says so.
- **The first account** of an empty database needs no invitation. Create it
  right after the first deploy, before the address is known to others.

### Confirmed addresses

Registering emails a link that confirms the address. An account with an
unconfirmed address can use the whole app except for **emailing clients**:
sending an invoice by email and enabling an email reminder rule answer `403`
`EMAIL_NOT_VERIFIED` (`lib/auth/confirmed-email.ts`). Otherwise, with open
registration, anyone could send mail through the deployment. The app shows a banner until the
address is confirmed. Accounts that existed before this rule confirm once;
Google accounts count as confirmed.

On a deployment without email (`RESEND_API_KEY` or `RESEND_FROM_EMAIL` missing)
nobody is asked to confirm anything, and the pages say that a forgotten password
cannot be reset.

### Two-factor sign-in

`lib/auth/two-factor.ts` and `lib/auth/totp.ts` (RFC 6238: SHA-1, 6 digits, 30
seconds). Accounts with a password can turn it on at `/app/profile`; Google
accounts use Google's two-step verification.

- **Setting up** needs the password, so a stolen session cannot lock the owner
  out, and takes effect once a code from the app has matched. The QR code is
  drawn on the server and never leaves the app.
- **Codes** are accepted for the current step and one step before or after. The
  step of the last accepted code is stored, so no code works twice, not even in
  two simultaneous sign-ins.
- **Recovery codes**: ten codes of 80 random bits, shown once. Only SHA-256
  hashes are stored, and using a code deletes it. New codes replace the old ones.
- **The secret** is encrypted with AES-256-GCM (`lib/team/secrets.ts`) under
  `WORKSPACE_NOTIFICATION_ENCRYPTION_KEY`. Without that key two-factor cannot be
  turned on and the account page says so. If the key is lost, app codes are
  refused and recovery codes still work.
- **Turning it off** and renewing recovery codes need the password. The owner is
  told by email when two-factor is turned on or off.
- **A password reset keeps it on.** The one exception is an account whose
  address had never been confirmed: opening the link is then the first proof of
  who owns the address, and whoever set up two-factor before may be a stranger.
  For the same reason that reset revokes the API keys and open invitations of
  the workspaces the account owns and turns their webhooks and Slack off. People
  who already joined stay and are listed on the team page.
- Somebody who lost both the phone and the recovery codes needs an operator, who
  checks who they are and then runs:
  `UPDATE "User" SET "twoFactorSecret" = NULL, "twoFactorEnabledAt" = NULL, "twoFactorLastStep" = NULL WHERE "id" = '…';`

### Sign-in throttling

`lib/auth/login-throttle.ts`, counted like the other
[rate limits](#rate-limiting), before the password is checked:

| Counts | Limit |
|---|---|
| Attempts from one browser or IP address on one account | 10 per 15 minutes; starts over after a successful sign-in |
| Attempts on one account from everyone except its known browsers | 50 per 15 minutes |
| Attempts from one IP address on any account | 100 per 15 minutes |
| Two-factor codes on one account; its known browsers together have a count of their own | 10 per hour |

- Over a limit the answer is "too many attempts", also for an address without an
  account. No account is ever locked: each limit ends with its window.
- A successful sign-in, and a password reset, leave a signed cookie that marks
  the browser as known to that account (`lib/auth/known-device.ts`). A known
  browser has its own count, so strangers who guess a password from many
  addresses cannot keep the owner out. The cookie grants nothing else and is
  void after "sign out everywhere" or a password change.
- Somebody under such an attack on a browser they never used can reset the
  password by email and sign in at once, or wait until the attack pauses.

### Emailed links

`lib/auth/tokens.ts`. A link carries 256 random bits; the database holds only
their SHA-256 hash, the purpose, the address and the expiry.

| Link | Works for | Effect |
|---|---|---|
| Confirm address | 24 hours | Marks the address as confirmed. If it is a new address, also changes the account to it; that needs the session of that account, so a mistyped address cannot hand it to a stranger, and the old address is told |
| Reset password | 1 hour | Sets the password, ends every session, marks the browser as known, voids every other link of the account and tells the owner by email |

- Using a link deletes it, so it works once; of two concurrent uses one wins.
- Opening the page does not use the link, because mail scanners open links.
- Asking for a new link does not void earlier ones, so a stranger cannot break
  the link its owner is about to open. One address gets at most 5 emails of a
  kind per hour.
- The email that confirms an address does not repeat the name that was typed in,
  because whoever registers chooses both. Names are one line without a web
  address.
- Links are built from `NEXT_PUBLIC_APP_URL` or `NEXTAUTH_URL`, never from the
  `Host` header.
- Tokens are removed from the addresses in Sentry and PostHog events
  (`lib/redact.ts`). Pages under `/auth` send no referrer, and those behind
  emailed links are not indexed.

### Account enumeration

Nothing tells a visitor whether an address has an account:

- Registration, when it is allowed, answers `201` for a new and for a taken address, after the same
  minimum time. The owner of a taken address gets an email; the account does not
  change.
- Sign-in answers the same for an unknown address, a wrong password and a
  Google-only account, and always runs one bcrypt comparison.
- "Forgot password" and changing the address answer before they look the address
  up.
- Workspace invitations accept any address and do not say whether it has an
  account.

One way remains: whoever registers an address and can then sign in with the
password they chose knows that the address was free. That creates an account and
is limited to 10 registrations per minute and address.

## Authorization

Workspace roles (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`) and the capability
matrix are defined in `lib/workspaces.ts` and documented in
[docs/WORKSPACE_RBAC.md](docs/WORKSPACE_RBAC.md), which is the canonical
reference.

Platform administrators (DevTools, global feature flags, uptime, global admin
APIs) are the user ids listed in `ADMIN_USER_IDS`, checked by
`isPlatformAdmin` in `lib/devtools/access.ts`. An empty list means nobody is a
platform admin outside `next dev`, where any signed-in user is treated as one
for convenience. `ADMIN_EMAILS` and `NEXT_PUBLIC_ADMIN_EMAILS` are ignored.
Workspace `OWNER`/`ADMIN` never grants platform-admin access.

`WORKSPACE_AUTH_MODE` controls the workspace rollout: `compat` falls back to
user-owned rows when membership is missing, while `enforce` fails closed. Run
production on `enforce` once the backfill is verified
([docs/WORKSPACE_RBAC.md](docs/WORKSPACE_RBAC.md#migration-sequence)).

## Request protection

### CSRF

Double-submit cookie, enforced in `middleware.ts` with helpers from
`lib/security/csrf.ts`:

- Applies to `POST`, `PUT`, `PATCH` and `DELETE` on `/api/*`. A request must
  send the `x-csrf-token` header with the same value as the CSRF cookie,
  compared in constant time; otherwise the response is `403`.
- The cookie is `__Host-csrf-token` in production (Secure, `Path=/`, no
  Domain) and `csrf-token-v2` elsewhere. It is readable by same-origin
  JavaScript by design (`lib/security/csrf-client.ts` echoes it), `SameSite=Lax`.
  The middleware issues it on any page or `/api/*` response that lacks it.
- Exemptions:
  - `/api/auth/*` (NextAuth has its own CSRF token).
  - Signature-verified endpoints, exact path and `POST` only: the three
    signed provider webhooks `/api/payments/stripe/webhook`,
    `/api/payments/midtrans/notification`, `/api/webhooks/resend`, and the
    public share-link checkout `/api/share/checkout`, whose verified
    signature is the HMAC invoice share token in the request body, and the
    federation ingest `/api/federation/events` (peer bearer plus RSA/HMAC
    event signature, see [Federation](#federation)). Any path
    added to this list must verify a signature before touching the database,
    fail closed when its secret is missing, and never read session cookies.
    The middleware does not issue the CSRF cookie on these responses.
  - `/api/v1/*` requests that carry `Authorization: Bearer inv_live_…` (API-key
    clients are not browser sessions).
  - Everything when `NODE_ENV=test`.

### Security headers and CSP

Set for every path in `next.config.ts`:

- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy: camera=(), geolocation=(), microphone=(), usb=()`,
  `Cross-Origin-Opener-Policy: same-origin-allow-popups`.
- `Referrer-Policy: no-referrer` for addresses that carry a token
  (`SIGNED_LINK_PATHS`: `/share`, `/receipts`, `/auth`,
  `/app/workspace-invitations`). Add a new kind of signed link there.
- Pages are `noindex` unless they opt in (`app/layout.tsx`,
  `lib/site-metadata.ts`); only the landing page, sign-in, registration,
  privacy policy and terms do.
  API answers carry `X-Robots-Tag: noindex, nofollow`.
- `Strict-Transport-Security: max-age=63072000` in production. It leaves out
  `includeSubDomains` and `preload`, because the app cannot know whether every
  other host under the same domain serves HTTPS.

HTTPS is also enforced per route with `enforceHttps` (`lib/security.ts`), which
returns `403` when `x-forwarded-proto` is not `https` in production, and by the
`/api/v1` authorizer.

The **Content-Security-Policy** comes from `buildContentSecurityPolicy()` in
`lib/security/csp.ts`:

- **Pages** get theirs from `middleware.ts`, with a new 128-bit nonce for every
  request. Next puts the nonce on its own scripts. `script-src` is
  `'self' 'nonce-…' 'strict-dynamic'` plus the hosts below: no `'unsafe-inline'`
  and no `'unsafe-eval'`. Only `next dev` adds `'unsafe-eval'`, which React's
  development tools need.
- `'strict-dynamic'` lets scripts that carry the nonce load others. That is how
  Midtrans' `snap.js` and PostHog's extensions are loaded. Browsers that support
  it ignore the host list in `script-src`; older ones use the list.
- **API answers and files** get the same policy from `next.config.ts` with
  `script-src 'none'`.
- `style-src` keeps `'unsafe-inline'`. React writes `style` attributes, which a
  nonce cannot allow, and the chart and graph libraries insert style elements.
  Injected CSS cannot run code.
- `connect-src` is self plus, when they are configured, the PostHog host
  (`NEXT_PUBLIC_POSTHOG_HOST`, with PostHog Cloud's regional hosts) and the host
  of `NEXT_PUBLIC_SENTRY_DSN`. `frame-src` is self and the Midtrans host, which
  is sandbox or production depending on whether `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY`
  starts with `SB-Mid`. `worker-src 'self'`, `frame-ancestors 'none'`,
  `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`,
  `upgrade-insecure-requests`.
- Every page is rendered per request (the root layout reads cookies), which a
  nonce requires. A page that is ever made static would lose its scripts.
- The service worker (`lib/pwa/service-worker.js`) answers only for the few public files it
  caches and leaves every other request to the browser, so the page's policy
  applies to them and not the worker's.

An inline `<script>` added to the app needs the nonce: read it from the
`Content-Security-Policy` request header in a server component.

### Data on the device

The service worker (`lib/pwa/service-worker.js`) keeps one public file,
`/offline.html`, in Cache Storage and never adds a response at runtime, so
there is nothing to clear on sign-out. Every answer to an API `GET`, PDFs
included, is sent with `Cache-Control: private, no-store` (`middleware.ts`).

### Rate limiting

Limits are fixed windows of one minute, counted by `lib/request-counter.ts`.
Over the limit the answer is `429` with `Retry-After`.

| Limiter | Counts per | Limit per minute |
|---|---|---|
| `rateLimit(request, bucket, { userId })` in `lib/rate-limit.ts`, applied by `workspaceRoute` and the other session routes | Signed-in user and bucket | 240 for everyday reads and writes; 60 for PDFs and receipts; 30 for CSV import and workspace administration; 30 for sending an invoice by email; 20 for exports and AI calls; 10 for starting a measurement or a search for slow pages |
| `rateLimit(request, bucket)` without a user | Client IP address and bucket (an IPv6 /64 counts as one address) | 10 for registration, `GET /api/health?db=1` and federation ingest; 20 for the share-link checkout, 60 for opening a page behind a signed link, 30 for its files and answers |
| `consumeApiRateLimit` in `lib/api-v1/rate-limit.ts` | API key, or address when the key is missing or invalid; checked before the key | 120, with rate-limit headers |

- **Store**: Upstash Redis when it is configured, so the limit holds across
  serverless instances; otherwise process memory, so the effective limit scales
  with the number of warm instances.
- **When Redis does not answer** (1 s timeout, one retry), the instance counts
  on its own. The limiter therefore neither fails open (no limit at all) nor
  fails closed (an outage of Redis would take the app down).
- **Client address**: the first `x-forwarded-for` entry. Vercel overwrites that
  header; behind another proxy, configure it to replace the header instead of
  appending to it, or a client can choose its own address.

### Customer API keys

Implemented in `lib/api-keys.ts` and `lib/api-v1/auth.ts`; documented for
clients in [docs/API.md](docs/API.md).

- Format `inv_live_<prefix>_<secret>`. Only the public prefix and a SHA-256
  hash of the secret are stored (`ApiKey.prefix`, `ApiKey.secretHash`); the
  full token is shown once at creation and compared in constant time.
- Scopes: `invoices:read`, `invoices:write`, `clients:read`, `clients:write`.
  New keys default to read-only.
- Keys belong to one workspace, can expire (`expiresAt`) and be revoked
  (`revokedAt`). Managing keys requires the `manage_workspace` capability, and a
  key only works while its creator has it: every request checks the membership.
- Requests must use HTTPS; a workspace id that does not match the key is `403`.

### Webhooks from providers

Each webhook verifies a signature over the raw body before any database work
and fails closed when its secret is missing. Details per provider, including
status codes and deduplication, are in [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

| Endpoint | Verification | On bad signature |
|---|---|---|
| `/api/payments/stripe/webhook` | `stripe.webhooks.constructEvent` with `STRIPE_WEBHOOK_SECRET` and the `stripe-signature` header | `400`; `503` when not configured |
| `/api/payments/midtrans/notification` | SHA-512 of `order_id + status_code + gross_amount + MIDTRANS_SERVER_KEY` compared with `signature_key` (`verifyMidtransSignature`, `lib/payments/lifecycle.ts`) | `403` |
| `/api/webhooks/resend` | Standard Webhooks (svix) signature with `RESEND_WEBHOOK_SECRET` (`verifyResendWebhook`, `lib/email/resend.ts`) | `400` |

### Scheduled endpoints

`/api/cron/*` routes call `requireCronAuthorization` (`lib/cron-auth.ts`):
the only accepted credential is `Authorization: Bearer $CRON_SECRET`, compared
in constant time. A secret in the query string is ignored, so the request is
`401`. In production a missing `CRON_SECRET` returns `503`; outside production
the routes are open when it is unset.

### Public links

- Whoever has a link has its access, so every link names one resource and
  expires. Tokens are HMAC-SHA256 over the payload, keyed with
  `INVOICE_SHARE_SECRET`, falling back to `NEXTAUTH_SECRET`
  (`lib/signed-links.ts`). Production refuses to issue links when neither is
  set. Wrong, expired, foreign and ended tokens all answer `404`.

  | Link | Opens | Lasts | Ends early |
  |---|---|---|---|
  | `/share/<invoice>` | One invoice, its PDF and receipts, and payment | 30 days, and 30 days past the due date, from an email; 7 days from the portal | – |
  | `/share/quotes/<quote>` | One quote, its PDF, and the answer | 90 days; answering ends at the quote's own date | Deleting the quote |
  | `/share/clients/<client>` | All issued invoices, the balance, open quotes and statements of one client | 365 days | "Replace link" on the client page (`Client.portalVersion` is part of the token) |

- Pages behind a link are not indexed, send no referrer, and their files are
  `private, no-store`. Drafts are never shown on the portal.
- A client answers a quote through `POST /api/share/quote-decision`
  (`app/api/share/quote-decision/route.ts`). The token in the body is the only
  credential and is checked before the database is read; the answer must name
  the revision the client was shown, and the quote row is locked while it is
  recorded.
- The share page can start a checkout through `POST /api/share/checkout`
  (`app/api/share/checkout/route.ts`). The token is the only credential: no
  session or cookie is read. Checks, in order: IP rate limit
  (`share-checkout` bucket, 20/min; a coarse first line only), a 4 KB body
  cap, schema validation, token verification (`503` when the share secret is
  missing in production; `404` for a missing, bad, expired or foreign token
  and for a missing invoice, so the route never reveals whether an invoice
  exists), provider configured and the workspace allowed to take online payments
  (`ONLINE_PAYMENT_WORKSPACE_IDS`), invoice payable (`SENT`/`UNPAID`/`OVERDUE`,
  else `409`), currency. A client `Idempotency-Key` header is ignored; the
  server derives the key from provider, invoice and a 30-second window, so
  concurrent requests from any instance collapse onto one `PaymentAttempt`
  and at most one new attempt per invoice and provider is created per
  window. A request in a later window reuses the active share attempt
  instead (never an attempt started from the app). Stripe and Midtrans are
  told when the attempt ends, so an old page cannot be paid beside a new one.
  Only a changed balance or currency starts another earlier; if both are
  paid, the second payment is flagged for a refund. The
  response carries only the Stripe URL or the Snap token, never
  attempt ids or amounts. The `payment=…` query parameter on the share page
  is display-only; only signed provider webhooks mark an invoice `PAID`.
- Workspace invitations expire after 7 days (`lib/team/invitations.ts`).

### Federation

`lib/federation/bus.ts` and `lib/federation/protocol.ts`; off unless
`ENABLE_AI_FEDERATION=true`:

- A report is signed with RSA-SHA256 when `FEDERATION_PRIVATE_KEY` is set,
  otherwise with HMAC-SHA256 using `FEDERATION_HMAC_SECRET`. The bearer token
  `FEDERATION_TOKEN_SECRET` reaches every peer on each delivery and therefore
  never signs. With `FEDERATION_PUBLIC_KEY` set, only events signed with that
  peer's key are accepted.
- Inbound events pass the peer bearer (`lib/federation/auth.ts`, fail closed),
  a rate limit, a 16 KB cap, a strict schema, the signature and a 5-minute
  window before anything is written. The unique hash of the signature rejects
  replays, also when the unsigned event `id` is changed. Contract:
  [docs/INTEGRATIONS.md](./docs/INTEGRATIONS.md#federation-peers).
- A peer that asks for `/api/federation/status` learns whether federation works
  and nothing about other peers. Sharing a report needs a platform administrator.

### AI agents

The agents reach the database only through `lib/ai/agent-db.ts`, which refuses
every table but their own and raw SQL, so neither a prompt nor a bug can make
them read or change customer data. What they change by themselves is recorded
with the state before and after, audited, and can be reverted
([docs/ai/governance.md](./docs/ai/governance.md)).

## Secrets

All secrets come from environment variables; none are stored in the
repository. `.env.example` holds placeholders only. Configure production
values in the Vercel project settings and staging values in the GitHub
`staging` environment (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).

| Secret | Protects | Effect of rotation |
|---|---|---|
| `NEXTAUTH_SECRET` | Session JWTs; fallback for share links | Signs everyone out; invalidates share links that used the fallback |
| `INVOICE_SHARE_SECRET` | Invoice share links | Outstanding share links stop working |
| `CRON_SECRET` | `/api/cron/*` | Update the Vercel cron configuration at the same time |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Checkout, webhook verification | Rotate in the Stripe dashboard first, then redeploy |
| `MIDTRANS_SERVER_KEY` | Snap API and webhook signatures | Same as above, in the Midtrans dashboard |
| `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET` | Email sending, webhook verification | Same as above, in Resend |
| `WORKSPACE_NOTIFICATION_ENCRYPTION_KEY`, `WORKSPACE_NOTIFICATION_ENCRYPTION_KEYRING` | AES-256-GCM encryption of workspace Slack webhook URLs and two-factor secrets (`lib/team/secrets.ts`) | Keep the old key in the keyring and re-encrypt; see [Notification key rotation](#notification-key-rotation) |
| `FEDERATION_TOKEN_SECRET`, `FEDERATION_HMAC_SECRET`, `FEDERATION_PRIVATE_KEY` | Federation signatures and peer auth | Coordinate with every peer |
| `GOOGLE_CLIENT_SECRET`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `POSTHOG_API_KEY`, `UPSTASH_REDIS_REST_TOKEN` | Third-party access | Rotate at the provider |

`INVOSMART_E2E_PROVIDER_BASE_URL` is test-only. The app refuses to start with
it on Vercel or with live provider keys, and `release:certify` rejects it.

### Notification key rotation

Workspace Slack webhook URLs (`WorkspaceNotificationEndpoint.secretCiphertext`)
and two-factor secrets (`User.twoFactorSecret`) are encrypted with AES-256-GCM (`lib/team/secrets.ts`) in one of two formats:

- `v1:<iv>:<tag>:<ciphertext>`: legacy. The key is not recorded, so the
  reader tries the active key, then each keyring key.
- `v2:<fingerprint>:<iv>:<tag>:<ciphertext>`: the fingerprint is the first 8
  hex characters of SHA-256 of the key, and the reader picks that key from the
  keyring. An unknown fingerprint fails closed (the delivery is marked
  `invalid_config`).

`WORKSPACE_NOTIFICATION_ENCRYPTION_KEY` is the active key (it encrypts);
`WORKSPACE_NOTIFICATION_ENCRYPTION_KEYRING` lists previous keys, comma
separated, that are still accepted for decryption. A keyring entry that does
not encode 32 bytes is skipped with a warning naming only its position, so a
typo there cannot break decryption with the active key; a malformed active
key still fails closed.

**One-time enablement of v2 writes.** New ciphertexts stay `v1` until
`WORKSPACE_NOTIFICATION_ENCRYPTION_V2_WRITE=true`, so the release that added
the v2 reader can be rolled back safely until then.

1. Deploy the release with the v2 reader (flag unset).
2. Verify that Slack reminder delivery still works.
3. Set `WORKSPACE_NOTIFICATION_ENCRYPTION_V2_WRITE=true` and redeploy.

After the first `v2` write, rolling back to a build without the v2 reader is
unsafe: that build cannot decrypt `v2` endpoints.

**Rotation runbook** (requires v2 writes to be enabled):

1. Generate a new key (`openssl rand -base64 32`). Set it as
   `WORKSPACE_NOTIFICATION_ENCRYPTION_KEY` and move the old key into
   `WORKSPACE_NOTIFICATION_ENCRYPTION_KEYRING`.
2. Deploy. Existing endpoints keep working through the keyring.
3. Run `npm run secrets:reencrypt` (dry run) and then
   `npm run secrets:reencrypt -- --apply` with the production `DATABASE_URL`
   and the same key variables. The script re-encrypts every endpoint and
   two-factor secret with the active key, verifies each new value before writing, never overwrites a
   secret changed while it runs (`skipped_concurrent`), and prints counts and
   failing ids only. Re-run it until `failed` and `skipped_concurrent` are 0.
4. Remove the old key from the keyring on the next deploy.

Rotate this key quarterly, and immediately if it may have leaked. The steps
for the deploy side are in
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#rotating-the-notification-key).

## Dependencies

`npm audit --omit=dev --audit-level=high` runs on every pull request
(`build-and-test`) and fails on a high or critical advisory in a production
dependency. As of 2026-12-24 `npm audit --omit=dev` reports 0 findings.

- `package.json` `overrides` pin patched versions where the direct dependency
  still asks for a vulnerable range: `postcss` for `next` (build time only),
  `deepmerge-ts` and `effect` for `@prisma/config` (read by the Prisma CLI).
  Remove an override once the parent package requires a patched version.
- An advisory without a fix is accepted only with an entry here that says what
  reaches the vulnerable code. There are none today.
- Development-only packages (test runner, linters, semantic-release) are not
  part of the gate; they never run in the deployed app.

## Data privacy

The public privacy policy (`lib/legal/privacy.ts`, `/privacy`) repeats the facts
below for users in plain language. Change it, in both languages, whenever this
section changes.

### Personal data held

| Model | Personal data | Purpose |
|---|---|---|
| `User` | `name`, `email`, bcrypt `password` hash, encrypted two-factor secret | Accounts and login |
| `AccountToken` | `email` an account link was sent to | Confirming addresses, password reset |
| `Client` | `name`, `email`, `phone`, `address` | Invoice recipients |
| `Invoice` | `client` (name), `items`, `notes`, `emailLog` | Billing and delivery history |
| `WorkspaceInvitation` | invitee `email` | Team invitations |
| `AuditLog` | `userId`, `ipAddress`, `details` (login events include the email address) | Security and change audit |
| `ReceiptAuditLog` | `actor`, `meta` | Receipt verification history |
| `ExplanationLog` | `actor` (may be an email address) | AI decision explanations |
| `PaymentAttempt`, `PaymentEvent` | Provider payloads in `metadata` and `payload` | Payment reconciliation |
| `InvoiceReminderDelivery` | delivery `errorMessage` (may echo the recipient) | Reminder delivery state |

### Where personal data leaves the system

- **Resend**: recipient email address, invoice details and a signed payment
  link (`lib/invoices/send.ts`, `lib/reminders/senders.ts`);
  account emails with the name and address of the user (`lib/auth/account-mail.ts`).
- **Stripe and Midtrans**: invoice amount, currency and reference; the
  customer enters payment details on the provider's page, not in InvoSmart.
- **Workspace Slack endpoints**: reminder notifications to the URL each
  workspace configures (stored encrypted).
- **Platform Slack and Discord webhooks** (`SLACK_WEBHOOK_URL`,
  `DISCORD_WEBHOOK_URL`): automated actions, trust score and uptime alerts
  (`lib/monitoring/operator-alerts.ts`). These carry operational data, not customer records.
- **Federation peers**: the name of the deployment and five numbers about its
  agents (`lib/federation/protocol.ts`). The schema has no other field.
- **Sentry**: error events (`instrumentation.ts`, `sentry.server.config.ts`, `instrumentation-client.ts`).
  `lib/monitoring/sentry-privacy.ts` turns off user info, cookies, headers,
  bodies, query strings, SQL parameters and local variables, and cleans
  addresses and tokens out of error messages.
- **PostHog**: product analytics; no `identify()` call with user details
  exists in the app code. The browser sends only events the app names:
  autocapture, recordings and surveys are off, and addresses lose their query
  and token (`lib/telemetry.ts`). Server events pass through `lib/redact.ts`.
- **Server logs** (the host's log viewer): written by `lib/logger.ts`, which
  removes secrets and contact details (`lib/redact.ts`); see
  [docs/OBSERVABILITY.md](docs/OBSERVABILITY.md#structured-logging).
- **OpenAI or Gemini**: invoice text and receipt images sent to the AI
  routes (`/api/invoices/ai`, `/api/receipts/ai-scan`, `/api/ai/*`), and
  questions to the assistant with the records needed to answer them
  (`/api/assistant`). A receipt photo is only read; the app does not store it.

### Retention and deletion

A daily cron, `/api/cron/retention` (03:00 UTC, `lib/retention/purge.ts`),
applies these periods:

| Data | Kept for | What happens after |
|---|---|---|
| `AuditLog` rows | 12 months (`RETENTION_AUDIT_LOG_DAYS`, default 365) | Deleted. This also removes the audit evidence older than 12 months. |
| `AuditLog.ipAddress` | 90 days (`RETENTION_IP_DAYS`, default 90; must not exceed the audit-log period) | Set to `null`; the row stays until its own 12 months are up. |
| Notifications, finished webhook deliveries and conversations with the assistant (`Notification`, `WebhookDelivery`, `AssistantMessage`) | 90 days (`RETENTION_NOTIFICATION_DAYS`) | Deleted. Waiting deliveries are never deleted. |
| Reminder occurrences and their deliveries (`InvoiceReminderOccurrence`, `InvoiceReminderDelivery`, including delivery error messages) | 12 months after `scheduledAt`, once the occurrence is `SENT`, `FAILED` or `SKIPPED` (`RETENTION_REMINDER_DAYS`, default 365) | Deleted; deliveries go with their occurrence (FK cascade). Pending or retrying occurrences are never deleted. |
| Financial records of a closed workspace (`Organization.closedAt`) | 10 years (`RETENTION_CLOSED_WORKSPACE_DAYS`, default 3650) | The workspace, its invoices, payments, receipts, credit notes, expenses and clients are deleted. |
| Payments, payment attempts, payment events (including provider payloads), invoices, expenses, receipts and receipt audit logs of a workspace in use | Indefinitely | Not purged. They are financial records needed for reconciliation and dispute handling, and the unique `PaymentEvent (provider, providerEventId)` is what stops a replayed webhook from settling twice, so deleting events would weaken that idempotency. |

The periods are a product decision; `RETENTION_ENABLED` is only a first-run
safety gate (the cron purges nothing until it is `true`, see
[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md#scheduled-jobs)). Each run deletes
at most `RETENTION_BATCH_SIZE` x `RETENTION_MAX_BATCHES` rows per step,
refuses an invalid configuration, skips while another run holds its
`CronLease`, and writes a `RETENTION_PURGE` audit row with its counts. A run
that fails part-way answers `500` with the counts of the batches it already
committed and still writes the audit row, with `failed: true` and the failing
step (never the error message).

Not covered: AI and agent logs (trust reports are deleted after 30 days),
`UptimeCheck`, `FederationInboundEvent` and `FederationMetrics` are kept
indefinitely.

**What a person can do themselves** (`lib/workspace-closing.ts`,
`lib/workspace-export.ts`, `lib/auth/account-export.ts`):

- *Export*: every record of a workspace as one `.xlsx` file (owner or admin),
  and everything stored about the account as JSON.
- *Hand over a workspace*: the owner names another member. The change locks the
  workspace row, so there is always exactly one owner.
- *Close a workspace* (owner): access ends for everyone, signed links stop
  working, and all rows are deleted that are not financial records. Issued
  invoices with payments, receipts and credit notes, expenses and the clients
  they name stay, without anyone having access, until the period above ends.
- *Delete the account*: refused while the person owns a workspace that others
  use. Workspaces only they use close with it. The `User` row stays as an empty
  shell (`deletedAt`), because documents in other workspaces name their
  creator; address, name, password, two-factor secret, tokens, memberships and
  notifications are erased, what they set up ends (API keys, invitations,
  webhooks) or passes to the owner (recurring invoices), and all sessions end. Their `AuditLog` rows stay for the period above.

The last three ask for the password again (or the address, for an account that
signs in with Google) and count towards the limit of 10 tries in 15 minutes.

## AI assistant

`/api/assistant` (`lib/assistant/`) lets a language model answer questions about
one workspace. The model is treated as untrusted, because it reads text that
clients and others wrote.

- **It only reads.** The model answers with the name of a tool and arguments. The
  server checks both and runs the query inside the workspace of the session.
  There is no way to name another workspace, and unknown tools and arguments are
  refused.
- **Changes are proposals.** For a new draft, sending an invoice, recording a
  payment or saving a client the server checks the request, stores what would
  run (`AssistantAction`), and shows it to the member in its own words, not the
  model's. Nothing happens until the member confirms; that needs the `write`
  permission at that moment, works once, and expires after 15 minutes. It runs
  the same service as the page, and fails when the invoice changed meanwhile.
  Emails go to the saved address of the client only.
- **Its answers are plain text.** They are never rendered as links, images or
  markup, so an answer cannot send data anywhere.
- **Limits:** 10 questions a minute per person, `AI_ASSISTANT_DAILY_LIMIT` a day
  per workspace, 6 model calls per question.
- Confirmed proposals are in the audit log as `ASSISTANT_ACTION`.

## Audit logging

`logAuditEvent()` in `lib/audit/auditLogger.ts` writes `AuditLog` rows with
`tenantId` (workspace), `userId`, `action`, `entity`, `entityId`, `details`
(JSON) and `ipAddress`. Writes never block the request: a failed write is
logged to the console and dropped. No code path updates or deletes audit rows.

Logged actions (`AuditAction`): invoice create, update, delete and automatic
overdue; client create, update and delete; register, login success, login
failure and logout; password change, reset request and reset, address
confirmation and change, name change, two-factor on, off and new recovery
codes, and signing out everywhere (these belong
to the person, not to a workspace, so `tenantId` is empty); automated actions of the agents, reverting and re-applying them,
decisions on recommendations, experiments and the autonomy loop switch; feature
flag changes with the old and new value;
invoice email accepted, delivered, delayed, failed, bounced, complained and
suppressed. Payment webhooks log received, refunded,
duplicate-payment-refund-required and manual-review events as
`INVOICE_UPDATE` entries.

Receipt verification has its own trail in `ReceiptAuditLog`
(`lib/receipts/service.ts`).

**Who can read it**: `GET /api/admin/audit-logs`
returns the rows of the caller's current workspace. It requires
`canManageWorkspace` (the `manage_workspace` permission), so only `OWNER` and
`ADMIN` can read the workspace's audit log, which includes other members'
login events and IP addresses; `MEMBER` and `VIEWER` get `403`. Without a
workspace (the `LEGACY` compatibility context), callers see only their own
rows. The `/app/admin/audit-logs` page is separate: it is platform-admin only
and lists every tenant.
