# Outbound API v1 — route inventory and OpenAPI draft

Docs only. Generated 25 Nov 2026 from the OUT2b head (PR #581), which contains OUT1a (#497) and
OUT2 (#504). The route facts below carry the line numbers of that head, not of the base branch:
none of this code is on `claude/clever-thompson-awnwcc` yet.

## Routes that exist

| Method | Path | Auth | Rate limit | Idempotency | Source |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/v1/search` | `Authorization: ApiKey <keyId>:<secret>` | 60 s window per key, `X-Api-Key-Id` echo, 429 + `Retry-After` | none | `server/outbound-api.ts:146`, auth `:118-142`, mount `:144` |
| GET | `/api/v1/quotes/{quoteId}` | same | same | none | `server/outbound-api.ts:258` |
| POST | `/api/v1/bookings` | same | same | **required** `Idempotency-Key`, ≤ 128 chars, keyed per customer agency | `server/app.ts:111`, router mount `server/app.ts:217` |

Auth detail (`server/outbound-api.ts:118-142`): the key row gives customer, agency, sandbox flag and
the per-key limit. The secret is compared as a SHA-256 hash in constant time. The rate window is a
fixed 60 s bucket per key, so a burst at the end of one window and the start of the next can pass
2x the limit; it is not a sliding window.

## Error codes in code

| Status | Code | Where |
| --- | --- | --- |
| 401 | `INVALID_API_KEY` | `server/outbound-api.ts:123`, `:131`; `server/app.ts:116` |
| 429 | `RATE_LIMITED` (+ `Retry-After`) | `server/outbound-api.ts:134-137` |
| 400 | `INVALID_PAGINATION` | `server/outbound-api.ts:161` |
| 400 | `VALIDATION_FAILED` (+ `details.fields`) | `server/outbound-api.ts:163`, `:173`; `server/app.ts:127`, `:138` |
| 404 / 410 | `QUOTE_NOT_FOUND` / `QUOTE_EXPIRED` | `server/outbound-api.ts:263-264`; `server/app.ts:133` |
| 404 | `QUOTE_NOT_FOUND` (quote owned by another customer) | `server/outbound-api.ts:267`; `server/app.ts:134` |
| 409 | `QUOTE_NATIONALITY_MISMATCH` | `server/app.ts:141` |
| 409 | `PRICE_CHANGED` | `server/app.ts:157`, `:162`, `:179` |
| 409 | `OCCUPANCY_EXCEEDS_CAPACITY` | `server/app.ts:159` |
| 400 | `IDEMPOTENCY_KEY_REQUIRED` | `server/app.ts:123` |
| 422 | `IDEMPOTENCY_KEY_REUSED` | `server/app.ts:152` |

Envelope: `{ code, message, retryable, requestId, details? }`, built by `fail()` at
`server/outbound-api.ts:84` and `apiFail()` at `server/app.ts:112`. `requestId` comes from the
request context and falls back to a fresh uuid, so it is always present.

## Paths the spec mentions but code does not have

`docs/api/bed4book-api-v1.openapi.yaml` (written earlier in this lane) lists nine paths. Only three
exist. The rest are marked `x-status: missing` in `outbound-v1.yaml`:

- `GET /content/hotels`, `GET /content/hotels/{hotelId}`
- `DELETE /quotes/{quoteId}`
- `GET /bookings`, `GET /bookings/{bookingId}`, `POST /bookings/{bookingId}/cancel`

## Validate

```bash
uv tool run --quiet --from openapi-spec-validator openapi-spec-validator docs/openapi/outbound-v1.yaml
```

`pip` is absent in this workspace, so `uv tool run` is the working path (same tool as the earlier
`docs/api/` draft). A linter proves shape only; it cannot prove the request bodies match
`server/validation.ts`.

## What this draft does not cover

- No webhooks, no push notifications, no cancellation. The spec asks for them; code has none.
- No OAuth, no per-scope keys. One key = one customer, read plus book.
- No pagination on `/bookings` because the route does not exist.
- `Offer` and `HotelSummary`/`RoomSummary` are `additionalProperties: true` on purpose: the pricing
  layer adds fields (`roomKey`, `groupKey`, per-night arrays) and pinning them here would make the
  document lie the moment `server/pricing.ts` changes. The named fields are the ones the tests assert.
- Sandbox behaviour is described in prose at `POST /bookings` but has no separate schema field; the
  response shape is identical, which is the point of a sandbox key.
