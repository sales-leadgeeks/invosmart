# Runbook: reminder delivery

How automatic reminders are created and sent, how to see that they are not, and how to fix it.

Related: [DEPLOYMENT.md](../DEPLOYMENT.md#scheduled-jobs) (cron table), [INTEGRATIONS.md](../INTEGRATIONS.md) (Resend, WhatsApp, Slack), [DATABASE.md](../DATABASE.md) (tables), [backup-restore.md](./backup-restore.md) (damaged data).

## How it works

```
every 5 minutes (vercel.json)
 ├─ /api/cron/reminders          lib/reminders/schedule.ts
 │    Marks invoices past their due date OVERDUE, then creates an
 │    InvoiceReminderOccurrence per enabled rule and open invoice whose
 │    reminder is due: 09:00 in the workspace's time zone, offsetDays from
 │    the due date. The occurrence key is unique, so a rerun creates nothing.
 │
 └─ /api/cron/reminder-delivery  lib/reminders/deliver.ts
      One InvoiceReminderDelivery per channel of the rule. Each is claimed by
      one worker, sent, and written back as SENT, RETRY, FAILED or SKIPPED.

/api/webhooks/resend, /api/webhooks/whatsapp   lib/reminders/feedback.ts
      What happened after the provider took the message: a delivery sets
      deliveredAt, a bounce or complaint turns SENT into FAILED.
```

**After an outage** the next run makes up for reminders of the last 7 days (`CATCH_UP_DAYS`), but only for rules and invoices that existed at the time, and only the latest one per invoice. The others are recorded as `SKIPPED` with the error `superseded`.

| Status | Meaning | Next |
|---|---|---|
| `PENDING` | Waiting for the first attempt | `PROCESSING` |
| `PROCESSING` | A worker has it | Its result; after 10 minutes without one, back to `RETRY` |
| `RETRY` | A temporary failure | Again after 5 min, 15 min, 1 h, 6 h; `FAILED` after 5 attempts |
| `SENT` | The provider accepted it; with `deliveredAt`, it arrived | `FAILED` if the provider reports a bounce or complaint |
| `FAILED` | Will not be tried again by itself. Every member gets a notification | "Send again" |
| `SKIPPED` | There was nothing to send, see the code | – |

## Where to look

**The workspace** sees all of this under **Reminders** (`/app/reminders`): counts per state, the reason of each failure, "Send again" for one or all failed reminders. A client whose address bounces is marked on their page, and automatic email to them stops.

**The operator** sees all workspaces with SQL:

```sql
-- Results of the last day
SELECT "channel", "status", "errorCode", count(*) FROM "InvoiceReminderDelivery"
WHERE "updatedAt" > now() - interval '24 hours' GROUP BY 1, 2, 3 ORDER BY 4 DESC;

-- Should have moved already: anything here for more than 15 minutes means the cron job is not running
SELECT "id", "status", "attempts", "nextAttemptAt", "claimedAt", "errorCode" FROM "InvoiceReminderDelivery"
WHERE ("status" = 'PROCESSING' AND "claimedAt" < now() - interval '15 minutes')
   OR ("status" IN ('PENDING', 'RETRY') AND coalesce("nextAttemptAt", "createdAt") < now() - interval '15 minutes')
ORDER BY "updatedAt" LIMIT 50;
```

Every change also writes an `INVOICE_REMINDER_*` audit entry, and Vercel's **Cron Jobs** page shows the status of each run.

> The cron routes are not dry runs. Calling them sends real messages.

## 1. Nothing is sent

1. **Cron Jobs page.** `503`: `CRON_SECRET` is not set. `401`: it does not match. `500`: read the runtime log. No runs at all: the production deployment did not include `vercel.json`, or the plan does not allow 5-minute crons.
2. **Rules.** `SELECT count(*) FROM "InvoiceReminderRule" WHERE "enabled"`. No rules, no reminders.
3. **Time.** Reminders are created from 09:00 local time, not at midnight.

Once the job runs again, the last 7 days are made up for by themselves.

## 2. Many failures

| Code | Cause | Action |
|---|---|---|
| `resend_http_401`, `_403` | API key or sender domain | Fix `RESEND_API_KEY` or verify the domain, then "Send again" |
| `resend_http_422` | Resend refuses the message, usually the address | Correct the client's address |
| `resend_http_429`, `_5xx`, `resend_error` | Limit or outage | Retried by itself; "Send again" once it is over |
| `email_not_configured` | `RESEND_API_KEY` or `RESEND_FROM_EMAIL` is missing | Set both and redeploy |
| `email_bounced`, `email_suppressed`, `email_complained` | The address does not work, or the client marked a message as spam | Correct the address. Do not send again to someone who complained |
| `whatsapp_190` | Access token expired or revoked | New permanent token |
| `whatsapp_132000`, `_132001` | The approved template does not match | Compare it with [INTEGRATIONS.md](../INTEGRATIONS.md#whatsapp) |
| `whatsapp_131026` | The number cannot receive the message | Correct the number, or use email |
| `slack_invalid_config` | The stored address cannot be decrypted | See below |
| `slack_http-error` | Slack removed the webhook | The workspace connects Slack again |
| `claim_timeout` | Workers died five times | Read the function logs; lower `?limit=` |

Skipped, not failed: `missing_recipient`, `missing_phone`, `recipient_bounced`, `recipient_complained`, `whatsapp_not_configured`, `slack_not_configured`, `paid_invoice`.

**`slack_invalid_config` for every workspace** means that `WORKSPACE_NOTIFICATION_ENCRYPTION_KEY` changed. Restore the old value, or put it in `WORKSPACE_NOTIFICATION_ENCRYPTION_KEYRING` and run `npm run secrets:reencrypt` ([SECURITY.md](../../SECURITY.md#notification-key-rotation)). If the old key is lost, each workspace connects Slack again.

**After an outage that hit many workspaces**, an operator can queue all recent failures at once. Take a copy of the rows first, and leave out bounces and complaints:

```sql
BEGIN;
WITH queued AS (
  UPDATE "InvoiceReminderDelivery" SET "status" = 'PENDING', "attempts" = 0, "nextAttemptAt" = now(),
         "claimedAt" = NULL, "redrives" = "redrives" + 1
  WHERE "status" = 'FAILED' AND "updatedAt" > now() - interval '24 hours'
    AND ("errorCode" LIKE 'resend\_%' OR "errorCode" = 'email_not_configured')
  RETURNING "occurrenceId")
UPDATE "InvoiceReminderOccurrence" SET "status" = 'PENDING' WHERE "id" IN (SELECT "occurrenceId" FROM queued);
-- check the count, then COMMIT or ROLLBACK
```

Settled invoices are skipped when their turn comes.

## 3. A client got the same reminder twice

- One occurrence per invoice, rule and due date, and one delivery per channel, are unique in the database. Two rules close together, or a changed due date, are two reminders by design.
- Email is sent with the idempotency key `reminder-delivery:v1:<occurrenceKey>:EMAIL`, which Resend honours for 24 hours. "Send again" uses a new key on purpose.
- WhatsApp and Slack have no idempotency keys. If a worker dies between sending and saving, the message is sent again after 10 minutes.

To stop a rule at once, turn it off under **Reminders**.
