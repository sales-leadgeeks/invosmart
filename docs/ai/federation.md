# Federation

Several InvoSmart deployments can tell each other how well their agents are doing. Each sends its own [trust score](./governance.md#skor-kepercayaan); each stores what it receives and shows the average. Nothing else is shared and nothing is applied: a peer's report never changes a deployment.

## Switching it on

Set `ENABLE_AI_FEDERATION=true`, `FEDERATION_TOKEN_SECRET`, one signing key and `FEDERATION_ENDPOINTS` (see [`.env.example`](../../.env.example)). Without the token or a key, `/devtools/ai-federation` says that federation is not configured and both routes refuse peers.

## What a report contains

The deployment's name (`FEDERATION_TENANT_ID`), the time, and five numbers: `trustScore`, `successRate`, `withdrawnRate`, `blockedRate` and `recommendations`. The schema is strict, so an event with any other field is refused ([`lib/federation/protocol.ts`](../../lib/federation/protocol.ts)).

```json
{
  "id": "6f1c…",
  "type": "telemetry_sync",
  "tenantId": "alpha",
  "timestamp": "2026-12-24T09:00:00.000Z",
  "signatureAlgorithm": "hmac-sha256",
  "signature": "9b1f…",
  "payload": { "trustScore": 82, "successRate": 0.8, "withdrawnRate": 0.1, "blockedRate": 0.05, "recommendations": 41 }
}
```

The signature covers the type, name, time and the five numbers, in that order, as a JSON array (`signedContent` in [`lib/federation/bus.ts`](../../lib/federation/bus.ts)):

- **HMAC-SHA256** with `FEDERATION_HMAC_SECRET`, which every peer shares. It must differ from the bearer token.
- **RSA-SHA256** with `FEDERATION_PRIVATE_KEY`. A deployment that has the peer's `FEDERATION_PUBLIC_KEY` accepts only events signed with that key. There is room for one peer key, so RSA suits a pair of deployments.

## Sending

An operator presses **Share the report** (`POST /api/federation/status`). The event goes to `<endpoint>/api/federation/events` of every peer with a 5-second timeout. Receiving a report never sends one, so two peers cannot keep each other busy.

## Receiving

`POST /api/federation/events` checks, in this order: federation is ready, rate limit, bearer token, size (16 KB), schema, signature, age (5 minutes either way), own report. Only then is the event stored in `FederationInboundEvent`; the unique hash of the signature makes a repeated event a duplicate, also under a new `id`. The status codes are in [INTEGRATIONS.md](../INTEGRATIONS.md#federation-peers).

`FederationInboundEvent.payload` holds the reports, so the latest one per deployment survives a restart. Reports older than 30 days no longer count. Every accepted or shared report adds a row to `FederationMetrics`, which is the history on the page.

`GET /api/federation/status` tells a peer with the token whether federation is ready, and nothing about other peers.

## Upgrading peers

Version 2 of the protocol signs different content and dropped the events `priority_share`, `trust_aggregate` and `model_update`, which had no effect, and payload encryption, which nothing used (peers talk over HTTPS). Older peers are refused with 400 or 401: upgrade all peers together.
