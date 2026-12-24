# Observability

What InvoSmart emits to understand its own health, where each signal lands, who is told, and what is missing. Written from the code on this branch; every claim names its file. Where something does not exist it says so in a **Gap** callout rather than implying it does.

Related: [DEPLOYMENT.md](./DEPLOYMENT.md#scheduled-jobs) (crons and post-deploy checks), [INTEGRATIONS.md](./INTEGRATIONS.md#observability) (provider contracts and env), [runbooks/reminder-delivery.md](./runbooks/reminder-delivery.md), [runbooks/backup-restore.md](./runbooks/backup-restore.md), [../SECURITY.md](../SECURITY.md).

## Signal map

| Signal | Emitted from | Where to look | Who is alerted |
|---|---|---|---|
| Unhandled client render error | `app/global-error.tsx` calls `Sentry.captureException` | Sentry project | Nobody by code. Alert rules live in Sentry's UI and are not in the repository |
| Client / server SDK errors and traces | `instrumentation-client.ts`, `sentry.server.config.ts` (traces sampled at 0.1 / 0.1 / 0.2) | Sentry project, release `invo-smart@<version>` (`lib/release.ts`) | Same as above |
| Route spans | `withSpan` in `lib/tracing.ts` (used by 9 route files), adds an `x-trace-id` response header | Sentry traces | None |
| Web vitals and navigation timing | `lib/rum.ts` -> `trackEvent("web_vital" / "navigation_timing")` -> PostHog (browser) | PostHog events `web_vital`, `navigation_timing` | None |
| Product and AI server events | `captureServerEvent` (`lib/server-telemetry.ts`): `invoice_created`, `invoice_updated`, `invoice_paid`, `invoice_deleted`, `invoice_pdf_generated`, `ai_*`, `ai_policy_violation` | PostHog events | None |
| Uptime of monitored URLs | `/api/cron/uptime` -> `runUptimeChecks` (`lib/monitoring/uptime.ts`) every 5 min | `UptimeCheck` table; `/app/admin/uptime`; `GET /api/admin/uptime` | Slack and/or Discord, if `SLACK_WEBHOOK_URL` / `DISCORD_WEBHOOK_URL` are set |
| Cron failures | HTTP status of each cron route; `error` log lines | Vercel **Cron Jobs** page and runtime logs | Nobody by code |
| AI auto-action created / reverted | `lib/ai/approval-gates.ts` -> `dispatchWebhookAlert` | `AiAutoAction` rows, `/app/admin/auto-actions`; Slack / Discord | Slack and/or Discord, if configured |
| AI auto-action, recovery, rollback audit | `logAuditEvent` in `lib/ai/approval-gates.ts`, `lib/ai/recoveryAgent.ts` | `AuditLog`; `/app/admin/audit-logs` | Nobody |
| Invoice, client, auth, workspace, API-key, payment-webhook audit | `logAuditEvent` in the routes listed under [Audit logs](#audit-logs) | `AuditLog` | Nobody |
| Reminder delivery state changes | `lib/reminders/deliver.ts` -> `AuditLog` (`INVOICE_REMINDER_*`) | `AuditLog`; `InvoiceReminderDelivery` rows | Nobody |
| Invoice email delivery events (delivered, bounced, complained...) | `app/api/webhooks/resend/route.ts` -> `AuditLog` (`INVOICE_EMAIL_*`) | `AuditLog`; `Invoice.emailLog` | Nobody |
| Platform admin misconfiguration | `warnAboutAdminConfig` (`lib/devtools/access.ts`), called from `instrumentation.ts` `register()` | Runtime logs (`[security] ...`) | Nobody |
| Unhandled server error | `onRequestError` in `instrumentation.ts` | `Unhandled request error` log line with the request id; Sentry | Same as Sentry errors |
| Liveness | `GET /api/health/live` (same as `/api/health`) returns `{status:"ok"}` without touching the database | Load balancer, manual `curl` | None |
| Readiness | `GET /api/health/ready` (same as `/api/health?db=1`) runs `SELECT 1` with a 2 s timeout; `503` when it fails (`lib/monitoring/health.ts`) | Uptime check, load balancer | See Uptime row |

> **Gap:** there is no on-call, paging or incident tooling in the repository. Slack/Discord webhooks are the only outbound alert path in code, and they cover only uptime and AI auto-actions. Everything marked "Nobody" depends on someone looking.

## Sentry

- **Files:** `instrumentation-client.ts` (browser), `sentry.server.config.ts` (server, loaded once by `instrumentation.ts` `register()`), `instrumentation.ts` (also exports `onRequestError`, which reports errors from server components, route handlers and middleware), `next.config.ts` (wrapped with `withSentryConfig`), `app/global-error.tsx`, `lib/tracing.ts`.
- **Env** (see [.env.example](../.env.example)): `SENTRY_DSN` (server), `NEXT_PUBLIC_SENTRY_DSN` (browser), `NEXT_PUBLIC_SENTRY_ENV` / `SENTRY_ENV` (environment name; default `NODE_ENV`), `ENABLE_TELEMETRY` and `NEXT_PUBLIC_ENABLE_TELEMETRY` (set `false` to disable). With no DSN, `enabled` is `false` and nothing is sent. `SENTRY_AUTH_TOKEN`, `SENTRY_ORG_SLUG`, `SENTRY_PROJECT_SLUG` are read by the AI optimizer (`lib/ai/optimizer.ts`) to pull issue metrics, not by the SDK.
- **Release tag:** `invo-smart@<NEXT_PUBLIC_APP_VERSION>` (`lib/release.ts`, default `v1.0.0`). Check "the Sentry release for new errors" after each deploy ([DEPLOYMENT.md](./DEPLOYMENT.md#after-every-production-deploy)).
- **Loading:** the browser SDK is a separate file, loaded after the page has loaded and only with a DSN (`lib/monitoring/sentry-browser.ts`). Errors from before that are kept and reported then.
- **Sampling:** traces 0.1 in the browser and on the server. Session replay is not enabled.
- **PII posture.** `lib/monitoring/sentry-privacy.ts` turns off every data category of the SDK (user info, cookies, headers, request and response bodies, query strings, SQL parameters, local variables, AI prompts), which Sentry collects by default since v11. `beforeSend` removes addresses, tokens and keys from error messages and drops Prisma messages. Do not put secrets or customer data in thrown error messages all the same. `captureException` is called explicitly in `app/global-error.tsx` and `middleware/withTiming.ts`.
- **CSP:** `connect-src` allows the host of `NEXT_PUBLIC_SENTRY_DSN` (`lib/security/csp.ts`), so regional and self-hosted Sentry work without a change.

> **Gap:** no source-map upload configuration (`org`, `project`, `authToken` options for `withSentryConfig`) is present in `next.config.ts`; stack traces may be minified.
>
> **Gap:** Sentry alert rules, ownership and the Sentry project name are not documented.

## PostHog

- **Browser:** `lib/telemetry.ts` (`initTelemetry`, `trackEvent`) using `posthog-js`; started by `components/telemetry/TelemetryProvider.tsx`, which also starts RUM. Pageviews are not auto-captured (`capture_pageview: false`); page leave is. Persistence is `localStorage+cookie`.
- **Server:** `lib/server-telemetry.ts` (`captureServerEvent`, `captureServerMetric`) posts each event to PostHog's `/batch/` endpoint with the project key `NEXT_PUBLIC_POSTHOG_KEY`. Inside a request (routes, webhooks, cron) the send is handed to Next's `after()`: the response is not delayed and the function stays alive until the event is out. Outside a request (scripts) the call itself waits. A failed send is a `warn` log line, never an exception; the timeout is 3 s. Events carry `release` and `environment`, use `distinctId` `"system"` unless the caller passes one, create no person profile, and pass through `lib/redact.ts`.
- **RUM:** `lib/rum.ts` reports CLS, FCP, LCP, TTFB and INP (FID fallback) plus navigation timing. Sampling per page load is `NEXT_PUBLIC_RUM_SAMPLE_RATE` (default `0.2`, clamped 0..1), overridable by `globalThis.__INVOSMART_RUM_RATE__` or `localStorage["invosmart:rum-sample-rate"]`. Bots (`/bot|crawler|spider|crawling/i`) are not sampled. Events include route, theme, viewport and connection information and the PostHog distinct id.
- **Env:** `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`, `POSTHOG_API_KEY`, `POSTHOG_API_HOST`, `POSTHOG_PROJECT_ID`, `ENABLE_TELEMETRY`, `NEXT_PUBLIC_ENABLE_TELEMETRY`. `POSTHOG_API_KEY` (a personal key) and `POSTHOG_PROJECT_ID` are only for the AI optimizer, which queries PostHog metrics.
- **CSP:** with `NEXT_PUBLIC_POSTHOG_KEY` set, the host in `NEXT_PUBLIC_POSTHOG_HOST` and, for PostHog Cloud, its regional hosts are allowed (`lib/security/csp.ts`).
- **PII posture:** server events include organization and invoice identifiers and AI metadata, not names or email addresses in the call sites reviewed (`app/api/invoices/route.ts`, `lib/reminders/deliver.ts`). RUM events include the PostHog distinct id. Any new event must follow the same rule.

> **Gap:** PostHog is the only consumer of web vitals. The `/api/dev/perf/summary` devtools endpoint builds its LCP/INP/FCP series with a deterministic generator (`generateTimeseries`), not from stored data, so it is not a monitoring source.
>
>
> **Gap:** no PostHog dashboards, alerts or event dictionary are in the repository.

## Uptime monitoring

- **Code:** `lib/monitoring/uptime.ts`, `app/api/cron/uptime/route.ts`, `app/api/admin/uptime/route.ts`, `app/app/admin/uptime/page.tsx`. Table `UptimeCheck`.
- **Schedule:** `*/5 * * * *` in `vercel.json`. Authenticated with `CRON_SECRET` (`lib/cron-auth.ts`).
- **Targets:** `UPTIME_MONITORED_ENDPOINTS` (comma-separated; relative paths are resolved against `NEXT_PUBLIC_APP_URL`, `NEXTAUTH_URL`, then `VERCEL_URL`), else `/api/health?db=1`. Each is probed sequentially with `GET`, a 5 s timeout and user agent `InvoSmart-Uptime-Monitor/1.0`. Only HTTP `200` counts as `UP`.
- **Alerting:** on every `DOWN` result, `dispatchWebhookAlert` posts to `SLACK_WEBHOOK_URL` and `DISCORD_WEBHOOK_URL` if set, with `actionType: "UPTIME_ALERT"`. Delivery errors are caught and logged, never thrown.
- **Viewing:** admin page `/app/admin/uptime` and `GET /api/admin/uptime` (platform admins only, `isPlatformAdmin`); 24-hour availability and average latency per URL (`getUptime24hStats`).

> **Gap:** the monitor runs inside the application it monitors (Vercel cron), so a total outage of the deployment or of Vercel crons also silences the alerts. There is no external probe.
>
> **Gap:** alerts fire on every failed check (every 5 minutes), with no de-duplication, no recovery notification, no consecutive-failure threshold and no retention/pruning of `UptimeCheck` rows.

## AI webhook alerts (Slack and Discord)

- **Code:** `lib/ai/webhooks.ts` (`dispatchWebhookAlert`, `formatSlackBlocks`, `formatDiscordEmbed`). Called from `lib/ai/approval-gates.ts` when an auto-action is created and when it is reverted (fire-and-forget with `.catch`), and from `lib/monitoring/uptime.ts`.
- **Env:** `SLACK_WEBHOOK_URL`, `DISCORD_WEBHOOK_URL` (both optional; with neither set the function returns an empty result). `SLACK_WEBHOOK_URL` is also the default for `lib/team/slack.ts` when no webhook is supplied.
- **Behaviour:** a single POST per target, no retry, no timeout set on the `fetch`, errors captured into the return value only. Payload includes action type, organization id, status, reason and confidence.
- **Separate path:** workspace reminder Slack messages do not use these env vars; they use each workspace's encrypted endpoint (`WorkspaceNotificationEndpoint`, `lib/team/slack.ts`) and are covered in [runbooks/reminder-delivery.md](./runbooks/reminder-delivery.md).

> **Gap:** `dispatchWebhookAlert` never throws; it returns `{ slack?, discord? }` with `ok: false` and an error string. None of the callers (`lib/ai/approval-gates.ts`, `lib/monitoring/uptime.ts`) inspects that result, and their `.catch`/`try` blocks only run on a throw, so a dead or revoked webhook URL fails silently.

## Audit logs

- **Table:** `AuditLog` (`tenantId`, `userId`, `action`, `entity`, `entityId`, `details` JSON, `ipAddress`, `createdAt`; indexed on tenant, user, action, entity and time). Write path: `logAuditEvent` in `lib/audit/auditLogger.ts`.
- **Writers (call sites):** NextAuth login success, failure and logout (`server/auth.ts`); registration; invoices and clients (internal and `/api/v1`); invoice templates; invoice email sends and the Resend webhook; Stripe and Midtrans payment webhooks; workspaces, invitations, members, API keys; AI auto-actions, approval gates and recovery rollbacks; reminder deliveries.
- **Read paths:** `/app/admin/audit-logs` (platform admins only; `/app/admin/audit-log` re-exports it), `GET /api/admin/audit-logs` (scoped to the caller's workspace via `canReadWorkspace`; a `tenantId` outside the caller's workspace is refused) and `GET /api/admin/audit-log` (re-exports the previous one).
- **PII:** rows hold `userId`, `ipAddress` (from `x-forwarded-for` or `x-real-ip`, `getClientIp`) and free-form `details`. Treat the table as personal data for retention and access purposes ([../SECURITY.md](../SECURITY.md)).

> **Gap:** `AuditLog` is purged by `/api/cron/retention` (rows after 12 months, IP addresses after 90 days; see [../SECURITY.md](../SECURITY.md#retention-and-deletion)), but `UptimeCheck` and the other event tables have no retention or pruning.
>
> **Gap:** `logAuditEvent` is called with `void` (fire and forget) in most places, so a failed audit write is lost without a trace in the response.

## Structured logging

Server code logs through `logger` (`lib/logger.ts`): `logger.info | warn | error(message, fields)`. The message is a constant sentence, everything that varies is a field. ESLint (`no-console`) refuses `console.*` in API routes, `lib/` and `server/`.

- **Format**: in production one JSON object per line, for example `{"time":"…","level":"error","message":"Stripe webhook failed","requestId":"…","error":{"name":"…","code":"…","message":"…","stack":["at …"]}}`. In development one readable line. `info` goes to `console.log`, `warn` and `error` to their own streams, so Vercel shows the right level.
- **Request id**: `middleware.ts` gives every page and API request an `x-request-id` (it keeps a well-formed id sent by a proxy), forwards it to the route and returns it on the response. Every log line written during the request carries it as `requestId`. To investigate a report, ask for the `x-request-id` response header and filter the logs by it. Requests answered by the CSRF check or the sign-in redirect have none: nothing ran.
- **Redaction**: `lib/redact.ts` replaces fields whose key names a secret or contact detail (`password`, `token`, `cookie`, `email`, `phone`, `address`, `ip`…) and cleans addresses, bearer tokens, provider keys, signed-link parameters, webhook URLs and database passwords out of any text. Prisma errors are logged without their message, which can quote query arguments. Client names and amounts are not recognised: log ids instead.
- **Per API request**: `withTiming` writes `API request` with method, path, status and duration for the invoice, template and AI routes.
- Responses from `withSpan`-wrapped routes also carry an `x-trace-id` header that matches the Sentry trace.

> **Gap:** no log drain or retention is configured; Vercel's own retention applies.

## Ownership and next steps (suggested, not implemented)

These close the largest gaps above, in order of value:

1. Set `UPTIME_MONITORED_ENDPOINTS` in production and add an external probe.
2. Add alert rules in Sentry and record them here.
3. Add a threshold and recovery message to uptime alerts.
4. Add a reminder-delivery health signal ([runbooks/reminder-delivery.md](./runbooks/reminder-delivery.md)).
5. Record backup and restore ownership ([runbooks/backup-restore.md](./runbooks/backup-restore.md)).
