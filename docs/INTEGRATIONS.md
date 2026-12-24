# External integrations

One section per external system InvoSmart talks to: what it is for, where the
code is, which variables configure it, how requests are authenticated, how
duplicates and failures are handled, and how it behaves when not configured.
Variables are described in [`.env.example`](../.env.example); security rules
that apply across providers are in [../SECURITY.md](../SECURITY.md).

The sandbox evidence required before a release (payment and email contract
matrices) is in
[runbooks/release-certification.md](runbooks/release-certification.md#payment-provider-contract),
not repeated here.

## Summary

| System | Direction | Required in production | If not configured |
|---|---|---|---|
| Stripe | Out (checkout) + in (webhook) | If Stripe checkout is offered | Checkout and webhook return `503` |
| Midtrans | Out (Snap) + in (notification) | If Midtrans checkout is offered | Checkout returns `503`; notifications fail the signature check (`403`) |
| Resend | Out (email) + in (webhook) | Yes, for all email | Sending answers `503 EMAIL_NOT_CONFIGURED`; webhook returns `400` |
| WhatsApp Cloud API | Out + in (webhook) | No | The channel cannot be chosen; reminders on it are skipped |
| Customer webhooks | Out | No | The settings page says that they are not set up |
| Google OAuth | In (sign-in) | No | Google sign-in is not offered |
| Gemini / OpenAI | Out | For AI features | AI routes answer `503 AI_NOT_CONFIGURED`; the pages say so |
| Upstash Redis / Vercel KV | Out | Yes | Rate limits, idempotency, caches and the agent stream fall back to process memory |
| Sentry | Out | Recommended | No error reporting |
| PostHog | Out | Recommended | No analytics; optimizer gets no metrics |
| Slack | Out | No | Alerts and workspace notifications are skipped |
| Discord | Out | No | Alerts skipped |
| Federation peers | Out + in | No | Bus disabled or local only |

## Payments

Both payment providers share one lifecycle (`lib/payments/lifecycle.ts`,
`lib/payments/settlement.ts`, `lib/payments/money.ts`):

- Each checkout creates a `PaymentAttempt` keyed by
  `(provider, idempotencyKey)` and `(provider, providerOrderId)`.
- Each webhook is stored as a `PaymentEvent`, unique on
  `(provider, providerEventId)`, so a replayed event is detected and answered
  `200 { duplicate: true }` without a second state change.
- Webhooks check that amount and currency match the attempt
  (`verifyAmountAndCurrency`). On a mismatch they return `400` and change
  nothing.
- A payment that arrives for an invoice that is already settled creates no
  `Payment`. It is logged as `DUPLICATE_PAYMENT_REFUND_REQUIRED` in the audit
  log and needs a manual refund.
- A payment recorded for an invoice that was marked `PAID` without a
  `Payment` is flagged for manual review.
- Refunds update the attempt. A full refund moves the invoice back to
  `UNPAID`.
- Checkout routes require the workspace `write` capability; reading payment
  status requires `read` ([WORKSPACE_RBAC.md](WORKSPACE_RBAC.md)).
- A checkout can be started only for invoices in `SENT`, `UNPAID` or
  `OVERDUE`. `PAID` returns `409 { error: "Invoice is already paid" }` and
  `DRAFT` returns `409 { error: "Invoice is not payable" }`.

Checkout routes accept an optional `Idempotency-Key` header. Reusing a key
whose attempt is no longer active returns `409`. Without a header, the server
derives a key per invoice and provider, so a retried click returns the active
attempt instead of creating a second one.

### Public checkout from the share link

The invoice email links to `/share/<id>?token=…&action=pay`. The share page
offers a pay button and `POST /api/share/checkout` starts the checkout without
a session, authorised by the share token ([SECURITY.md](../SECURITY.md#public-links)).

- **Provider choice**: `IDR` invoices default to Midtrans, any other currency
  to Stripe; when only one provider is configured and can charge the
  currency, that one is used. The other configured provider is offered as a
  secondary button. With `action=pay` the default provider starts once on
  load.
- **Configured means**: Stripe `STRIPE_SECRET_KEY`; Midtrans
  `MIDTRANS_SERVER_KEY` and `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` (snap.js is
  loaded on the share page only when Midtrans is offered).
- **Idempotency**: the route ignores a client `Idempotency-Key` and uses
  `share:<provider>:<invoiceId>:<30-second window>`, so concurrent requests
  share one attempt. Any later request first reuses the active, unexpired
  attempt whose key starts with `share:<provider>:<invoiceId>:` (an attempt
  started from the app is never reused: its return URLs point into the app),
  so a reload after the window still gets the same checkout; a new attempt
  is created only once that one is no longer active. A request that finds
  the attempt still waiting for the provider gets `409 { retry: true }`; one
  whose window attempt failed at the provider gets
  `503 { retry: true }` with `Retry-After` until the next window. The page
  retries a `retry: true` answer up to 3 times, 1.5 s apart (at most 4
  requests per click; the route allows 20 per minute per IP).
- **Back from the provider**: the page drops `action=pay` from the address
  bar before leaving for the provider, so Back or a reload does not start
  another checkout, and resets the button when the page is restored from the
  back/forward cache.
- **Return URLs**: Stripe `success_url`/`cancel_url` are the share URL plus
  `payment=success` or `payment=cancelled`, built from `NEXT_PUBLIC_APP_URL`,
  then `NEXTAUTH_URL`, then the request origin. Snap callbacks return to the
  share URL with `payment=success` or `payment=pending`. The parameter only
  shows a notice; the invoice becomes `PAID` through the signed webhooks
  below, like any other checkout.
- **Attribution**: the attempt metadata and the Stripe session metadata carry
  `source: share_checkout`; the Stripe `userId` metadata is the invoice owner.

### Stripe

- **Purpose**: card checkout through Stripe Checkout Sessions.
- **Code**:
  - `lib/payments/stripe.ts`: client, API version `2025-02-24.acacia`
  - `app/api/payments/stripe/create-session/route.ts`
  - `app/api/payments/stripe/webhook/route.ts`
- **Env**: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
- **Outbound**: the attempt's idempotency key is passed to
  `stripe.checkout.sessions.create` as Stripe's own idempotency key.
- **Webhook**: `POST /api/payments/stripe/webhook`. Register this URL in the
  Stripe dashboard. It is exempt from CSRF.
  - Verification: `stripe.webhooks.constructEvent` over the raw body with the
    `stripe-signature` header.
  - Handled events: `checkout.session.completed`,
    `checkout.session.async_payment_succeeded`,
    `checkout.session.async_payment_failed`, `checkout.session.expired`,
    `charge.refunded`, `charge.dispute.created`. Other events get `200 { ignored: true }`.
  - A dispute changes nothing on the invoice, because the bank decides later;
    the team gets a notification.
  - Responses:

    | Status | When |
    |---|---|
    | `503` | Stripe is not configured |
    | `400` | Signature header missing, signature invalid, or amount/currency mismatch |
    | `404` | Unknown attempt or invoice |
    | `403` | Payment ownership mismatch |
    | `500` | Unexpected error; Stripe retries |

    Money for an invoice that is void, was paid online already, or now has
    another currency creates no payment: the attempt is marked as needing a
    refund and the team is notified. The same rule applies to Midtrans.
- **Not configured**: both routes return `503`.

### Midtrans

- **Purpose**: Indonesian payment methods through Snap.
- **Code**:
  - `lib/payments/midtrans.ts`: Snap client
  - `app/api/payments/midtrans/create/route.ts`
  - `app/api/payments/midtrans/notification/route.ts`
  - `lib/security/csp.ts`: Snap script and frame hosts
- **Env**: `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`,
  `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY`. Keys starting with `SB-Mid` select the
  sandbox, anything else production: the server key for the API, the client key
  for the popup. Always take both from the same environment.
- **Webhook**: `POST /api/payments/midtrans/notification`. Set it as the
  notification URL in the Midtrans dashboard. It is exempt from CSRF.
  - Verification: SHA-512 of `order_id + status_code + gross_amount + MIDTRANS_SERVER_KEY`
    compared in constant time with `signature_key` (`verifyMidtransSignature`).
    An empty server key always fails.
  - Event id: `notification_id` when present, otherwise a fingerprint of
    transaction id, order id and statuses (`createMidtransEventId`).
  - Times come without an offset and are Jakarta time (GMT+7).
  - `settlement` and `capture` count only with `status_code` 200, which the
    signature covers.
  - Refunds: the entries of `refunds` are added up once per
    `refund_chargeback_id`; without the list, `refund_amount` is the total.
  - `cancel` after `capture` means that the card was never charged. The payment
    is taken back in full and the invoice is open again.
  - `chargeback` and `partial_chargeback` notify the team and change nothing.
  - Unknown transaction statuses get `200 { ignored: true }` so Midtrans
    stops retrying.
  - Responses:

    | Status | When |
    |---|---|
    | `400` | Malformed payload, missing transaction id, or amount/currency mismatch |
    | `403` | Invalid signature |
    | `404` | Unknown attempt |
    | `500` | Unexpected error; Midtrans retries |
- **Not configured**: the create route returns `503`. Notifications fail the
  signature check (`403`).

## Email: Resend

- **Purpose**: invoice, quote and reminder emails, and account emails (confirm an address, reset a password, notices).
- **Code**: `lib/email/send.ts` (the only place that sends), `lib/email/resend.ts` (webhook signature), `lib/email/events.ts` (delivery events), `lib/invoice-delivery.ts` (status model and retry policy of invoice emails), `lib/auth/account-mail.ts` (account emails, at most 5 an hour per address and kind).
- **Env**: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_WEBHOOK_SECRET`, and `NEXT_PUBLIC_APP_URL` for links.
- **Not configured**: without the key or the sender address nothing is sent. The API answers `503 EMAIL_NOT_CONFIGURED`, the app says so, and automatic sending cannot be turned on. Nobody is asked to confirm an address, password reset by email answers `503 ACCOUNT_EMAIL_NOT_CONFIGURED`, and registration, sign-in and password changes keep working.
- **Retries**: only temporary failures (timeouts, network errors, HTTP 408, 409, 425, 429 and 5xx, `classifyEmailFailure`). Invoice emails allow 3 more attempts after 1, 5 and 30 minutes; reminders retry after 5 min, 15 min, 1 h and 6 h.
- **Webhook**: `POST /api/webhooks/resend`. Register it in Resend for the delivery events: delivered, delayed, failed, bounced, complained, suppressed.
  - The Standard Webhooks signature is checked with `RESEND_WEBHOOK_SECRET` (headers `svix-*` or `webhook-*`). `400` for a bad one, `200` for everything understood or not about this app, `500` if saving failed, so that Resend sends it again.
  - A bounce or complaint turns the reminder into a failed one, is remembered on the client (`Client.emailProblem`), stops automatic email to that address and notifies the team. A later delivery to the address clears a bounce; a complaint stays until the address changes.

## WhatsApp

- **Purpose**: reminders to the client's phone. Off unless `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_REMINDER_TEMPLATE` are set; the app then shows the channel as not set up.
- **Code**: `lib/whatsapp/client.ts`, `lib/whatsapp/webhook.ts`.
- **Consent**: Meta allows business messages only to people who agreed to them. The rule editor says so; the workspace is responsible for it.
- **Template**: a business can start a conversation only with a template that Meta approved. Create one in WhatsApp Manager, category *Utility*, under the name in `WHATSAPP_REMINDER_TEMPLATE`, in **both** languages, with six placeholders in the body, in this order: client, invoice number, issuer, open amount, due date, link.

  | Language | Body |
  |---|---|
  | Indonesian (`id`) | Halo {{1}}, invoice {{2}} dari {{3}} sebesar {{4}} jatuh tempo pada {{5}}. Lihat dan bayar di {{6}}. Abaikan pesan ini jika Anda sudah membayar. |
  | English (`en`) | Hello {{1}}, invoice {{2}} from {{3}} for {{4}} is due on {{5}}. View and pay it at {{6}}. Please ignore this message if you have already paid. |

- **Numbers**: `Client.phone` is turned into digits with a country code. A number that starts with 0 is read as Indonesian (0812… becomes 62812…).
- **Webhook**: `GET` and `POST /api/webhooks/whatsapp`, field `messages`, with `WHATSAPP_VERIFY_TOKEN` and `WHATSAPP_APP_SECRET`. Without it a message counts as sent even when it does not arrive.
- **Verified against**: the message and webhook formats of Meta's published Node SDK, and the local provider stub. A real account has not been used; see the [go-live checklist](DEPLOYMENT.md#go-live-checklist).

## Webhooks to customers

- **Purpose**: tell a customer's system what happened. Each workspace manages its endpoints under **Webhooks** (`/app/settings/webhooks`). The events, payload and signature are documented for receivers in [API.md](./API.md#webhooks).
- **Code**: `lib/webhooks/`. Deliveries are rows written in the transaction of the change (`outbox.ts`), so an event is sent exactly when the change was saved. `/api/cron/webhooks` sends them every minute (`dispatch.ts`).
- **Env**: `WORKSPACE_NOTIFICATION_ENCRYPTION_KEY`. Signing secrets are stored encrypted; without the key the page says that webhooks are not set up.
- **Retries**: 9 attempts over about three days, `Retry-After` respected. An endpoint that answers `410`, or had no success while a delivery used all its attempts, is turned off and the managers are notified.
- **Network protection**: `lib/net/safe-request.ts`. Only `https` on public addresses, checked again when the connection is made; no redirects, 15 seconds, 100 KB.

## Sign-in: Google OAuth

- **Code**: `server/auth.ts` (NextAuth Google provider).
- **Env**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, plus `NEXTAUTH_URL`.
  The redirect URI to register with Google is
  `${NEXTAUTH_URL}/api/auth/callback/google`.
- **Rules**:
  - Requires `email_verified: true`.
  - Refuses an email that already has a password account.
  - Marks the address as confirmed. The account has no password; its address,
    password and two-step verification are managed at Google.
  - Creates a user and personal workspace on first sign-in.
- **Not configured**: the provider is not registered and the sign-in page does
  not offer it.

## AI: Gemini and OpenAI

- **Code**: `lib/ai.ts`, used by `/api/invoices/ai`, `/api/receipts/ai-scan`,
  `/api/ai/invoice-insight`, `/api/ai/theme-suggest`, `/api/ai/explain`,
  `/api/assistant` (`lib/assistant/`) and `lib/ai/*`.
- **Env**: `GEMINI_API_KEY`, `OPENAI_API_KEY`, `OPENAI_BASE_URL` (optional,
  for an OpenAI-compatible API), `AI_REQUEST_TIMEOUT_MS` (optional, default
  20000). Both providers are called over REST; no SDK is installed.
- **Selection and failover**: when `GEMINI_API_KEY` is set, calls go first to
  Gemini (`gemini-2.5-flash`, REST `generativelanguage.googleapis.com`).
  Otherwise they go to OpenAI (`gpt-4o-mini`). When **both** keys are set, a
  timeout, network error or HTTP 408/429/5xx from the primary is retried once
  on the other provider (a model of the primary is swapped for the other
  provider's default); 400/401/403/404 are not retried. With neither key set,
  creating the client throws. See ADR 012.
- **Not configured or failing**: invoice drafts, receipt scans and the summary
  on `/app/insight` answer `AI_NOT_CONFIGURED` (`503`), `AI_UNAVAILABLE`
  (`502`) or `AI_ANSWER_INVALID` (`422`) and never a made-up result. The pages
  say so and stay usable without AI.
- **Limits**: the AI session routes allow 20 calls per minute per user and
  bucket (`lib/rate-limit.ts`), the assistant 10, with
  `AI_ASSISTANT_DAILY_LIMIT` questions a day per workspace. A question takes up
  to 6 calls. Each provider call is aborted after
  `AI_REQUEST_TIMEOUT_MS`, so a failed-over request can take up to twice that.

## Upstash Redis / Vercel KV

- **Code**:
  - `lib/redis.ts`: the one client, shared by everything below
  - `lib/request-counter.ts`: rate limits of the app and of `/api/v1`
  - `lib/api-v1/idempotency.ts`: idempotency keys
  - `lib/ai/orchestrator.ts`: agent event stream
  - `lib/ai/scaler.ts`
  - `lib/cache/theme-suggestions.ts`
- **Env**: `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, or
  `KV_REST_API_URL` and `KV_REST_API_TOKEN`. A blank variable counts as not
  configured.
- **Timeouts**: the client times out after 1 s and makes one retry, so requests
  degrade or return `503` instead of hanging.
- **Not configured or unreachable**: rate limits, caches and the agent stream
  fall back to process memory, so a limit then holds per instance and not across
  serverless instances (a warning is logged in production). Idempotency keys
  also use process memory when Redis is not configured, but refuse the write
  with `503` when it is configured and unreachable.

## Observability

### Sentry

- **Code**:
  - `sentry.server.config.ts` (loaded by `instrumentation.ts`) and `instrumentation-client.ts`: trace sample rate 0.1
  - Disabled on the server when `ENABLE_TELEMETRY=false`, in the browser when `NEXT_PUBLIC_ENABLE_TELEMETRY=false`, and in both without a DSN
- **Env**: `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ENV`,
  `NEXT_PUBLIC_SENTRY_ENV`.
- **Read API**: the AI optimizer reads issue metrics from the Sentry API
  (`lib/ai/optimizer.ts`) using `SENTRY_AUTH_TOKEN`, `SENTRY_ORG_SLUG` and
  `SENTRY_PROJECT_SLUG`.

### PostHog

- **Code**:
  - Browser analytics, toggled by `NEXT_PUBLIC_ENABLE_TELEMETRY`
  - Server events in `lib/server-telemetry.ts`: one `POST <host>/batch/` per
    event with a 3 s timeout and no retry
- **Env**: `NEXT_PUBLIC_POSTHOG_KEY` (project key) and
  `NEXT_PUBLIC_POSTHOG_HOST` for both. The server falls back to
  `POSTHOG_API_HOST`, then `https://app.posthog.com`.
- **Read API**: the AI optimizer queries PostHog (`lib/ai/optimizer.ts`) with
  `POSTHOG_API_KEY` (a personal key, never used to record events) and
  `POSTHOG_PROJECT_ID`.
- **CSP**: follows the key and host above (`lib/security/csp.ts`), so another
  region or a proxy needs no change.

## Notifications

### Slack

There are two separate uses:

1. **Workspace notifications.** Each workspace stores its own incoming-webhook
   URL, encrypted with `WORKSPACE_NOTIFICATION_ENCRYPTION_KEY` (AES-256-GCM,
   `lib/team/secrets.ts`; format `v1`, or `v2` with a key fingerprint, and
   previous keys accepted from `WORKSPACE_NOTIFICATION_ENCRYPTION_KEYRING`;
   rotation in [SECURITY.md](../SECURITY.md#notification-key-rotation)).
   - Only `hooks.slack.com` and `hooks.slack-gov.com` URLs are accepted
     (`lib/team/slack.ts`).
   - A workspace connects it under **Reminders**. Requests time out after 5 s;
     retries follow the reminder schedule.
2. **Platform alerts.** `SLACK_WEBHOOK_URL` receives AI auto-action and uptime
   alerts as Block Kit messages (`lib/ai/webhooks.ts`). It is also the default
   target of the `lib/team/slack.ts` notifier when no URL is passed.
   - These alerts are a single attempt with no timeout.
   - Failures are logged and never block the caller.

### Discord

`DISCORD_WEBHOOK_URL` receives the same AI auto-action and uptime alerts as
embeds (`lib/ai/webhooks.ts`). They are a single attempt with no timeout.
Leave it unset to disable.

## Federation peers

- **Code**:
  - `lib/federation/bus.ts`, `lib/federation/protocol.ts`
  - `lib/ai/federationAgent.ts`
  - `app/api/federation/events/route.ts`, `app/api/federation/status/route.ts`,
    `lib/federation/auth.ts` (peer bearer check)
- **Env**:
  - `ENABLE_AI_FEDERATION`
  - `FEDERATION_TENANT_ID`, `FEDERATION_ENDPOINTS` (comma-separated peer base URLs)
  - `FEDERATION_TOKEN_SECRET` (peer bearer token only, never a signing key)
  - `FEDERATION_HMAC_SECRET` (HMAC-SHA256 signing key; must differ from the
    bearer and be the same on every peer)
  - `FEDERATION_PRIVATE_KEY`, `FEDERATION_PUBLIC_KEY`, `FEDERATION_KEY_ID`
- **Signing and encryption**:
  - Outbound events are signed with RSA-SHA256 (private key) or HMAC-SHA256
    (`FEDERATION_HMAC_SECRET`). These are the only two algorithms; the
    protocol schema rejects anything else (`ed25519` was removed). Publishing
    fails when neither a private key nor the HMAC key is set.
  - A tenant whose public key is registered with the receiver must sign with
    RSA; HMAC events claiming that tenant are rejected.
  - Payloads can be encrypted with AES-256-GCM, with the key wrapped by RSA-OAEP.
  - Metadata passes through `sanitizeMetadata` before leaving. See
    [../SECURITY.md](../SECURITY.md#federation) and
    [ai/federation.md](ai/federation.md).
- **Outbound requests**: events are `POST`ed to `<peer>/api/federation/events`
  with `Authorization: Bearer $FEDERATION_TOKEN_SECRET`. Status is read from
  `<peer>/api/federation/status`. Neither request has a timeout or retry.
- **Inbound**: `/api/federation/status` accepts the peer bearer or a
  platform-admin session. `POST /api/federation/events` receives events from
  peers; it never reads a session or cookie and is CSRF-exempt. Checks, in
  order, and their answers:

  | Check | Failure answer |
  |---|---|
  | Federation enabled (`ENABLE_AI_FEDERATION` not `false`, bus configured) | `503 {error:"Federation disabled"}` |
  | Rate limit, `federation-events` bucket (10/min per IP; `LIMITS` in `lib/rate-limit.ts` if a busy peer needs more) | `429` with `Retry-After` |
  | `Authorization: Bearer $FEDERATION_TOKEN_SECRET` (constant time) | `401`; `503` in production when the secret is unset |
  | Body at most 64 KB (counted while reading, so also without `Content-Length`) | `413` |
  | JSON and FDP schema; the `payload` is validated with the schema of the event `type` | `400` (the body is not echoed) |
  | Signature (RSA-SHA256 with the sender's registered key, or HMAC-SHA256 with `FEDERATION_HMAC_SECRET`) | `401 {error:"Invalid federation signature"}` |
  | Event `timestamp` within 5 minutes of local time | `401 {error:"Stale federation event"}` |
  | Encrypted payload decrypts and matches the schema of its `type` | `400 {error:"Invalid federation event"}` (nothing recorded) |
  | Not seen before (unique SHA-256 of the signature in `FederationInboundEvent`) | `200 {accepted:false, duplicate:true}` |

  Otherwise the answer is `202 {accepted:true}`, or `202 {accepted:false}`
  for an echo of this instance's own event (recorded, not processed). A replay
  is detected even when the sender changes the event `id`, because the id is
  not signed. What happens to an accepted event is described in
  [ai/federation.md](ai/federation.md#inbound-events).
- **Rollout of `FEDERATION_HMAC_SECRET`**: HMAC events used to be keyed with
  the bearer token. Peers on an older version still do that and their HMAC
  events are now rejected (`401`), so every HMAC peer must deploy this version
  and set the same `FEDERATION_HMAC_SECRET` together. RSA-signing peers are
  not affected.

## Sandbox and test setup

- **E2E**: Playwright runs against a loopback provider stub. See
  [E2E_TESTING.md](E2E_TESTING.md#providers-one-loopback-stub-and-two-seams).
  - Resend and OpenAI are redirected with `RESEND_BASE_URL` and
    `OPENAI_BASE_URL`.
  - Stripe and Midtrans are redirected with the test-only
    `INVOSMART_E2E_PROVIDER_BASE_URL` (`lib/payments/e2e-provider-base.ts`).
    It is refused on Vercel and with live keys.
  - Webhooks are forged with the real signature algorithms
    (`test/e2e/support/webhooks.ts`).
- **Staging**: use Stripe test keys, Midtrans `SB-Mid` keys and a Resend
  staging domain. Run the contract matrices in
  [runbooks/release-certification.md](runbooks/release-certification.md)
  before a release that touches payments or email.
