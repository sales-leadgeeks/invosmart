# InvoSmart Customer API

The customer API is a workspace-scoped, versioned HTTP API for invoice and
client automation. It is deliberately separate from the browser session API:
existing `/api/*` routes remain compatible while integrations use `/api/v1/*`.

## Authentication

API keys are created from workspace settings by an `OWNER` or `ADMIN`. The raw
key is displayed only once. The database stores a digest, never the raw secret.

```http
Authorization: Bearer inv_live_<16-hex-prefix>_<secret>
```

Each key belongs to one workspace and has explicit scopes:

- `invoices:read`
- `invoices:write`
- `clients:read`
- `clients:write`

Expired or revoked keys return `401`. A valid key without the required scope
returns `403`. A key cannot select or authorize a different workspace.

## Version 1 resources

| Method | Path | Scope |
| --- | --- | --- |
| `GET` | `/api/v1/invoices` | `invoices:read` |
| `POST` | `/api/v1/invoices` | `invoices:write` |
| `GET` | `/api/v1/invoices/{id}` | `invoices:read` |
| `PATCH` | `/api/v1/invoices/{id}` | `invoices:write` |
| `DELETE` | `/api/v1/invoices/{id}` | `invoices:write` |
| `GET` | `/api/v1/clients` | `clients:read` |
| `POST` | `/api/v1/clients` | `clients:write` |
| `GET` | `/api/v1/clients/{id}` | `clients:read` |
| `PATCH` | `/api/v1/clients/{id}` | `clients:write` |
| `DELETE` | `/api/v1/clients/{id}` | `clients:write` |

List endpoints accept `limit` and `cursor`. The server applies workspace
filters before any resource identifier is resolved. Unknown resources return
`404` so identifiers from another workspace are not disclosed.

Create operations require an `Idempotency-Key`. Repeating a key with the same
request returns the original result; reusing it with a different request
returns `409 IDEMPOTENCY_CONFLICT`. A retry that arrives while the original
request is still running waits briefly, then returns `409
IDEMPOTENCY_IN_PROGRESS` with `Retry-After`. Keys are retained for 24 hours.

Idempotency keys and rate-limit windows are stored in Upstash Redis
(`UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN`, or the Vercel KV
equivalents) so they hold across serverless instances. When Redis is not
configured (local development) both use process-local stores. When Redis is
configured but unreachable, rate limiting falls back to a process-local window,
while create requests fail closed with `503 SERVICE_UNAVAILABLE` and
`Retry-After` rather than risk a duplicate write. The v1.4 GA gate still
requires this contract to be verified on the staging deployment.

## Amounts, taxes and statuses

- Amounts are numbers in the currency's major unit: `10.5` is USD 10.50 and
  `150000` is Rp 150.000. More decimals than the currency has are refused with
  `400 INVALID_REQUEST`.
- `subtotal + tax - discount = total` for every invoice. `taxes` lists each tax
  with its `rate`, `base` and `amount`.
- `taxRate` on a create is one tax for the whole invoice. When it is omitted,
  the workspace's default taxes apply (10% for workspaces that existed before
  tax settings, unless they changed it).
- The server computes every amount; totals in a request are ignored.
- Clients have `revenue`, the money received in the client's own currency, and
  `revenueByCurrency` with every currency. Currencies are never added together.
- An issued invoice can be changed until it is paid. A paid or void invoice
  answers `409`. Setting `status` to `PAID` records a payment of the balance;
  setting a paid invoice back to `SENT` or `UNPAID` removes payments recorded
  by hand and answers `409` when the invoice was paid online.
- `DELETE` answers `409` for an invoice with payments or credit notes.
- `status` can be `VOID` in responses. Voiding needs a reason and is done in
  the app.

## Response contract

Successful responses use:

```json
{
  "data": {},
  "meta": { "nextCursor": null, "hasMore": false, "limit": 20 },
  "requestId": "..."
}
```

Errors use a stable code and a request identifier:

```json
{
  "error": {
    "code": "INVALID_REQUEST",
    "message": "The payload is invalid",
    "details": {}
  },
  "requestId": "..."
}
```

Clients should use the HTTP status and `error.code`, not localized message
text, for retry and remediation decisions. Rate-limited responses include
`Retry-After` and the applicable limit headers.

## Webhooks

Owners and admins add endpoints under **Settings → Webhooks**. InvoSmart sends a
`POST` with a JSON body for each subscribed event, normally within a minute.

```http
POST /your/endpoint
Content-Type: application/json
webhook-id: evt_cmy1q9so8000u7dbrerg4p8qg
webhook-timestamp: 1798128000
webhook-signature: v1,K5oZfzN95Z9UVu1EsfQmfVNQhnkZ2pj9o9NDN/H/pI4=
```

```json
{
  "type": "invoice.paid",
  "timestamp": "2026-12-24T16:00:00.000Z",
  "data": {
    "invoice": {
      "id": "cmy1q9so8000u7dbrerg4p8qg",
      "number": "INV-202612-001",
      "status": "PAID",
      "client": "PT Nusantara Digital",
      "clientId": "cmy1q9s3s000a7dbrv9ugpi7i",
      "currency": "IDR",
      "total": 1776000,
      "paid": 1776000,
      "credited": 0,
      "balance": 0,
      "issuedAt": "2026-12-10T03:00:00.000Z",
      "dueAt": "2026-12-24T16:59:59.000Z",
      "paidAt": "2026-12-24T16:00:00.000Z"
    }
  }
}
```

| Event | When | Also in `data` |
|---|---|---|
| `invoice.created`, `invoice.issued`, `invoice.deleted` | Written, issued to the client, deleted | |
| `invoice.revised`, `invoice.voided` | An issued invoice changed or was cancelled | `reason` |
| `invoice.paid`, `invoice.reopened`, `invoice.overdue` | Fully settled, open again, past its due date | |
| `payment.recorded`, `payment.removed`, `payment.refunded` | Money received, entry undone, money returned | `payment.amount`, `payment.method` |
| `credit_note.created` | | `creditNote` |
| `quote.sent`, `quote.accepted`, `quote.declined` | | `quote` instead of `invoice` |

Amounts are in major units, as everywhere in v1. Read the items with
`GET /api/v1/invoices/{id}`.

**Verify every request.** The signature follows
[Standard Webhooks](https://www.standardwebhooks.com/), so an existing library
can check it. By hand: the HMAC-SHA256 of `{webhook-id}.{webhook-timestamp}.{raw body}`,
keyed with the base64-decoded part of the secret after `whsec_`, in base64.
`webhook-signature` holds one `v1,…` value per valid secret, separated by
spaces; accept the request if one matches, and refuse timestamps more than five
minutes old. After "Replace secret" both secrets sign for 24 hours.

**Answer with 2xx within 15 seconds.** Anything else, redirects included, is
tried again after 1, 5 and 30 minutes, 2, 6, 12, 24 and 24 hours. `webhook-id`
stays the same, so store it to ignore repeats. Events can arrive out of order;
use `timestamp`, or read the current state from the API. `410` turns the
endpoint off at once; so does failing every attempt without any success.

## OpenAPI and compatibility

The machine-readable contract is available at `/api/openapi.json`. The
developer-facing documentation renders the same contract and includes cURL
examples. Version 1 does not introduce breaking changes after GA; breaking
changes require a new `/api/v2` surface and a deprecation notice of at least
90 days.

## Operational requirements

- Record key creation, revocation, authentication failures, and mutating API
  calls in the existing audit log with the workspace and request ID.
- The v1 beta uses a process-local guard keyed by API-key identity and exposes
  limit state in response headers. Before v1.4 GA, configure the distributed
  Upstash limiter and retain the local guard only as an outage fallback.
- Track request count, latency, status, scope, and resource outcome without
  recording raw API keys or sensitive invoice contents.
- Keep provider/payment, reminder, and workspace-administration resources out
  of v1 until their staging certification gates are complete.
