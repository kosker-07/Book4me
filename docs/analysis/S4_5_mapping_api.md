# S4.5 Mapping — operator API draft (#475)

Analysis only. No product code and no migration file. This document drafts the operator
HTTP surface for the S4.5 hotel mapping engine: review queue, decisions, alerts, room/board
maps and the crisis flow.

Inputs:

- `docs/analysis/S4_5_mapping_engine.md` (merged, PR #468) — data model, states, scoring,
  sale gate, notifications, crisis flow.
- `docs/BED4BOOK_Sartname_Ek_S4_Entegrasyon.md` §S4.5 and test IDs S4-003, S4-011..S4-015.
- `docs/BED4BOOK_IS_PLANI.md` slices `IN2`, `MAP1`, `MAP2`.
- Code at base `aad816e` (`claude/clever-thompson-awnwcc`).

Read this together with the engine doc. The engine doc owns the tables and the scoring
model. This doc owns the HTTP contract, the test-ID table and the three small delivery
slices.

## 0. Scope, router and shared rules

### 0.1 What is proposed, not built

No mapping route, table or module exists at base `aad816e`. `supplier_hotels` and
`supplier_codes` (migration `086_supplier_content.sql`) are a supplier-only content cache
with no link to our `hotels`. The paths and payloads below are a proposal. They follow the
conventions of the routes that do exist.

### 0.2 Router and mount point

One router, `mappingRouter`, mounted from `server/app.ts` next to the other operator
routers (`hotelbedsSmokeRouter`, `hotelbedsTestBookingRouter`). All paths start with
`/api/operator/mapping`.

The existing `authenticate` gate keeps `/api/operator/*` reachable when a parent DMC is
suspended or a DMC contract is out of term (`server/http.ts:123`). That is correct: mapping
is platform-wide work, not tenant work. There is no `requireAgency` and no tenant scope. The
temporary-password rule still applies to operator routes.

### 0.3 Roles and masking

The draft gives every route:

```ts
authenticate, roles("system_admin", "back_office")
```

`back_office` access is Q1. If the owner wants decisions to stay operator-only, drop it
from the decision routes (or from all routes) and keep `system_admin`. `roles(...)` answers
`403 {"error":"FORBIDDEN"}` for every other role, including `master_agency` and
`sub_agency`. The supplier code and supplier hotel code are visible to the operator only. A
sub-agency never sees them (S1.10; `supplierOfferJson` already strips supplier identity from
search results).

### 0.4 Error envelope

Routes throw `httpError(status, code, extra)` and the existing middleware in
`server/app.ts` serialises it:

```json
{ "error": "MAPPING_NOT_FOUND" }
```

Extra fields are allowed:

```json
{ "error": "MAPPING_STATE_CONFLICT", "state": "auto" }
```

Shared codes:

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `INVALID_PAGINATION` | `limit` outside 1..100, `offset` below 0, or not an integer |
| 400 | `INVALID_FILTER` | unknown queue/alert filter value |
| 400 | `INVALID_BODY` | missing or malformed body field |
| 401 | `UNAUTHENTICATED` | no session token or expired session |
| 403 | `FORBIDDEN` | role is not `system_admin` or `back_office` |
| 404 | `MAPPING_NOT_FOUND` | unknown map id, or a non-UUID id |
| 404 | `ALERT_NOT_FOUND` | unknown alert id |
| 409 | `MAPPING_STATE_CONFLICT` | the action is not legal from the current state |
| 503 | `MAPPING_DISABLED` | mapping is switched off in this environment |

The booking route adds one gate error outside this router: `409 MAPPING_NOT_SELLABLE`
when a supplier quote belongs to a map that is no longer `auto` or `approved` (slice 2).

### 0.5 Environment guard

Migration `086` states that the Hotelbeds test environment forbids mapping (S4.14). The
proposal is one platform setting, `platform_settings.mapping_enabled` (boolean, default
`false`), owned by the same row as `supplier_test_markup_percent`. Every mapping route
returns `503 MAPPING_DISABLED` while it is false. Staging and test stay false. A live
contract flips it to true.

This makes the test-environment ban enforceable and testable instead of a comment.

### 0.6 Pagination and ids

List routes take `limit` (default 50, max 100) and `offset` (default 0). The response
carries `items`, `total`, `limit`, `offset`. Ids are UUIDs. `uuidParam(req,
"MAPPING_NOT_FOUND")` turns a malformed id into the same 404 as an unknown id, so the
route does not leak id format.

### 0.7 Audit

Writes use the existing `audit(client, actorId, agencyId, action, entityType, entityId,
detail)` helper inside the same transaction as the state change. `agencyId` is `null`:
mapping is a platform action. `before` and `after` hold the changed values. Action names
follow the dotted convention already in use (`booking.created`, `hotel.updated`):

| Action | Route |
| --- | --- |
| `mapping.approved` | approve |
| `mapping.rejected` | reject |
| `mapping.frozen` | freeze |
| `mapping.repaired` | release/repair |
| `mapping.room_mapped` | PUT room map (map and unmap) |
| `mapping.board_mapped` | PUT board map (map and unmap) |
| `mapping.alert_resolved` | resolve alert |
| `mapping.crisis_listed` | affected-bookings read (S4-015: every step audited) |
| `mapping.bookings_verified` | supplier read-back |
| `mapping.pending_notified` | daily digest worker, one row per notified map |

`mapping.crisis_listed` is the only audited read in this surface. It exists because
S4-015 says every crisis step is written to the audit log, and step 2 is "list the
affected bookings".

### 0.8 What this API does not do

- It does not run the content sync or trigger matching. Matching runs at the end of
  `createHotelbedsContentSync`. A manual "run matching now" button is deliberately out of
  scope; add it only if the owner asks.
- It does not write `hotel_external_codes`. Codes arrive from the DMC Excel import or the
  hotel admin, and the mapping engine only reads them.
- It does not expose supplier identity to any agency-facing route.
- It does not renumber or create migration files. Migration labels in this doc are `A` and
  `B`; Claude assigns the real numbers.

## 1. Endpoint summary

| # | Method and path | Purpose | Role | Audit | Slice |
| --- | --- | --- | --- | --- | --- |
| 1 | `GET /api/operator/mapping/summary` | panel counter: pending, 3-day, 7-day, frozen, open alerts | `system_admin`, `back_office` | none | 2 |
| 2 | `GET /api/operator/mapping/queue` | pending/frozen review queue, oldest first | `system_admin`, `back_office` | none | 1 |
| 3 | `GET /api/operator/mapping/maps/:id` | one map with scored candidates, room/board counts | `system_admin`, `back_office` | none | 1 |
| 4 | `POST /api/operator/mapping/maps/:id/approve` | accept a pending map (candidate or explicit hotel) | `system_admin`, `back_office` | `mapping.approved` | 1 |
| 5 | `POST /api/operator/mapping/maps/:id/reject` | "do not take this hotel" | `system_admin`, `back_office` | `mapping.rejected` | 1 |
| 6 | `POST /api/operator/mapping/maps/:id/freeze` | pull a live map and its offer from sale | `system_admin`, `back_office` | `mapping.frozen` | 3 |
| 7 | `POST /api/operator/mapping/maps/:id/release` | repair a frozen map, optional corrected hotel | `system_admin`, `back_office` | `mapping.repaired` | 3 |
| 8 | `GET /api/operator/mapping/maps/:id/affected-bookings` | crisis step 2 | `system_admin`, `back_office` | `mapping.crisis_listed` | 3 |
| 9 | `POST /api/operator/mapping/maps/:id/verify-bookings` | crisis step 3: ask the supplier which hotel was booked | `system_admin`, `back_office` | `mapping.bookings_verified` | 3 |
| 10 | `GET /api/operator/mapping/alerts` | suspicious-mapping alerts | `system_admin`, `back_office` | none | 3 |
| 11 | `POST /api/operator/mapping/alerts/:id/resolve` | close an alert | `system_admin`, `back_office` | `mapping.alert_resolved` | 3 |
| 12 | `GET /api/operator/mapping/maps/:id/rooms` | supplier room codes with our room mapping | `system_admin`, `back_office` | none | 1 |
| 13 | `PUT /api/operator/mapping/maps/:id/rooms/:supplierRoomCode` | set or clear one room map | `system_admin`, `back_office` | `mapping.room_mapped` | 1 |
| 14 | `GET /api/operator/mapping/maps/:id/boards` | supplier board codes with our board mapping | `system_admin`, `back_office` | none | 1 |
| 15 | `PUT /api/operator/mapping/maps/:id/boards/:supplierBoardCode` | set or clear one board map | `system_admin`, `back_office` | `mapping.board_mapped` | 1 |

`back_office` on every row follows Q1 (§0.3).

## 2. Endpoint details

### 2.1 `GET /api/operator/mapping/summary`

Panel counter for S4-013. No query.

Response `200`:

```json
{
  "pending": 12,
  "pendingWarn3d": 3,
  "pendingUrgent7d": 1,
  "frozen": 1,
  "openAlerts": 2,
  "lastNotifiedAt": "2026-11-22T06:00:00.000Z"
}
```

`pendingWarn3d` counts pending maps aged 3..6 days. `pendingUrgent7d` counts pending maps
aged 7 days or more. The bands are disjoint, so the operator can add them. `lastNotifiedAt`
is the newest `mapping.pending_notified` audit row, or `null`.

Errors: `401`, `403`, `503`.

### 2.2 `GET /api/operator/mapping/queue`

Query:

| Name | Type | Default | Rules |
| --- | --- | --- | --- |
| `state` | string | `pending` | `pending` or `frozen` |
| `supplierCode` | string | none | exact match, max 40 chars |
| `minAgeDays` | integer | 0 | 0 or more |
| `sort` | string | `age_desc` | `age_desc`, `age_asc`, `score_desc` |
| `limit` | integer | 50 | 1..100 |
| `offset` | integer | 0 | 0 or more |

Response `200`:

```json
{
  "items": [
    {
      "id": "a0f1c2d3-0000-4000-8000-000000000001",
      "state": "pending",
      "matchKind": "score",
      "score": 72.4,
      "supplierCode": "hotelbeds",
      "supplierHotelCode": "1234",
      "supplierHotel": {
        "name": "Hotel Marina Azul",
        "destinationCode": "PMI",
        "address": "Carrer de la Mar 10",
        "latitude": 39.57,
        "longitude": 2.65,
        "categoryCode": "4EST",
        "lastUpdate": "2026-11-20T08:00:00.000Z"
      },
      "candidate": {
        "hotelId": "b1e2d3c4-0000-4000-8000-000000000002",
        "name": "Marina Azul Hotel",
        "location": "Palma",
        "category": "4",
        "score": 72.4
      },
      "mappedHotel": null,
      "createdAt": "2026-11-18T09:00:00.000Z",
      "ageDays": 4,
      "severity": "warn"
    }
  ],
  "total": 12,
  "limit": 50,
  "offset": 0
}
```

`severity` is `info` (under 3 days), `warn` (3..6 days) or `urgent` (7 days or more).
For `state=frozen`, `mappedHotel` is filled and `candidate` is the best runner-up.

Errors: `400 INVALID_PAGINATION`, `400 INVALID_FILTER`, `401`, `403`, `503`.

### 2.3 `GET /api/operator/mapping/maps/:id`

Detailed review payload. The candidate list is capped at the top 5 scored hotels.

Response `200`:

```json
{
  "id": "a0f1c2d3-0000-4000-8000-000000000001",
  "state": "pending",
  "matchKind": "score",
  "score": 72.4,
  "supplier": {
    "code": "hotelbeds",
    "hotelCode": "1234",
    "name": "Hotel Marina Azul",
    "destinationCode": "PMI",
    "address": "Carrer de la Mar 10",
    "latitude": 39.57,
    "longitude": 2.65,
    "categoryCode": "4EST",
    "lastUpdate": "2026-11-20T08:00:00.000Z"
  },
  "mappedHotel": null,
  "candidates": [
    {
      "hotelId": "b1e2d3c4-0000-4000-8000-000000000002",
      "name": "Marina Azul Hotel",
      "location": "Palma",
      "category": "4",
      "score": 72.4,
      "distanceMeters": 180,
      "nameSimilarity": 0.86
    }
  ],
  "rooms": { "total": 8, "mapped": 0 },
  "boards": { "total": 3, "mapped": 0 },
  "decidedBy": null,
  "decidedAt": null,
  "frozenReason": null,
  "createdAt": "2026-11-18T09:00:00.000Z",
  "updatedAt": "2026-11-18T09:00:00.000Z"
}
```

Errors: `404 MAPPING_NOT_FOUND`, `401`, `403`, `503`.

The engine stores only `candidate_hotel_id` and `candidate_score` (best runner-up). The
other four candidates are rescored on read from stored fields; that is local work, with no
supplier call.

### 2.4 `POST /api/operator/mapping/maps/:id/approve`

Body:

```json
{ "hotelId": "b1e2d3c4-0000-4000-8000-000000000002", "note": "same address" }
```

`hotelId` is optional when the map has a candidate; it is required when the operator picks
a different hotel. `note` is optional, max 500 chars.

Rules:

- Allowed from `pending`.
- The target hotel must exist, be active, and belong to no conflicting external code.
- Approving sets `state='approved'`, `decided_by`, `decided_at` and stores the link.
- The write and the audit row share one transaction.

Response `200`:

```json
{
  "id": "a0f1c2d3-0000-4000-8000-000000000001",
  "state": "approved",
  "mappedHotel": { "id": "b1e2d3c4-0000-4000-8000-000000000002", "name": "Marina Azul Hotel" },
  "decidedBy": "c2f3e4d5-0000-4000-8000-000000000003",
  "decidedAt": "2026-11-22T10:00:00.000Z"
}
```

Errors: `400 INVALID_BODY`, `400 INVALID_TARGET_HOTEL`, `404 MAPPING_NOT_FOUND`,
`409 MAPPING_STATE_CONFLICT`, `409 HOTEL_CODE_CONFLICT`, `401`, `403`, `503`.

Audit: `mapping.approved`, entity `supplier_hotel_map`, `before {state}`,
`after {state, hotelId, note}`.

### 2.5 `POST /api/operator/mapping/maps/:id/reject`

Body:

```json
{ "reason": "different hotel" }
```

`reason` is optional, max 500 chars.

Rules: allowed from `pending`. The row becomes `rejected`, keeps no `hotel_id`, and the
daily notification stops (S4-013).

Response `200`:

```json
{
  "id": "a0f1c2d3-0000-4000-8000-000000000001",
  "state": "rejected",
  "decidedBy": "c2f3e4d5-0000-4000-8000-000000000003",
  "decidedAt": "2026-11-22T10:00:00.000Z"
}
```

Errors: `400 INVALID_BODY`, `404 MAPPING_NOT_FOUND`, `409 MAPPING_STATE_CONFLICT`, `401`,
`403`, `503`.

Audit: `mapping.rejected`, `before {state}`, `after {state, reason}`.

### 2.6 `POST /api/operator/mapping/maps/:id/freeze`

Body:

```json
{ "reason": "supplier confirmed a different hotel for booking BL-1042" }
```

`reason` is required, 1..500 chars.

Rules:

- Allowed from `auto` or `approved`.
- `state='frozen'` keeps `hotel_id` so affected bookings can be found.
- The sale gate stops returning the mapped offer immediately (S4-015 step 1).
- Response carries the affected counts so the operator sees the blast radius before
  opening the list; the list itself is `#8`.

Response `200`:

```json
{
  "id": "a0f1c2d3-0000-4000-8000-000000000001",
  "state": "frozen",
  "frozenReason": "supplier confirmed a different hotel for booking BL-1042",
  "affectedBookings": 2,
  "urgentBookings": 1
}
```

Errors: `400 INVALID_BODY`, `404 MAPPING_NOT_FOUND`, `409 MAPPING_STATE_CONFLICT`, `401`,
`403`, `503`.

Audit: `mapping.frozen`, `before {state}`, `after {state, reason}`.

### 2.7 `POST /api/operator/mapping/maps/:id/release`

Repair path after the crisis. This is the audited "fix the mapping" step (S4-015 step 5).

Body:

```json
{ "hotelId": "d3e4f5a6-0000-4000-8000-000000000004", "reason": "correct hotel confirmed" }
```

`reason` is required. `hotelId` is optional; when omitted the map returns to `approved`
with the stored hotel. When supplied it replaces the link, and the old link value is kept
in the audit `before`.

Rules: allowed from `frozen` only. The target hotel obeys the same conflict checks as
approve.

Response `200`:

```json
{
  "id": "a0f1c2d3-0000-4000-8000-000000000001",
  "state": "approved",
  "mappedHotel": { "id": "d3e4f5a6-0000-4000-8000-000000000004", "name": "Marina Azul Suites" },
  "decidedBy": "c2f3e4d5-0000-4000-8000-000000000003",
  "decidedAt": "2026-11-22T12:00:00.000Z"
}
```

Errors: `400 INVALID_BODY`, `400 INVALID_TARGET_HOTEL`, `404 MAPPING_NOT_FOUND`,
`409 MAPPING_STATE_CONFLICT`, `409 HOTEL_CODE_CONFLICT`, `401`, `403`, `503`.

Audit: `mapping.repaired`, `before {state, hotelId}`, `after {state, hotelId, reason}`.

### 2.8 `GET /api/operator/mapping/maps/:id/affected-bookings`

Crisis step 2. Lists bookings that reference the mapped hotel and were made through the
frozen supplier.

Query: `limit`, `offset` as in §0.6.

Response `200`:

```json
{
  "items": [
    {
      "bookingId": "e4f5a6b7-0000-4000-8000-000000000005",
      "bookingNo": "BL-1042",
      "agencyId": "f5a6b7c8-0000-4000-8000-000000000006",
      "agencyName": "Acme Travel",
      "checkIn": "2026-11-25",
      "checkOut": "2026-11-28",
      "guestNames": ["Ada Yilmaz"],
      "supplierReference": "HB-778812",
      "supplierState": "CONFIRMED",
      "urgent": true
    }
  ],
  "total": 2,
  "limit": 50,
  "offset": 0
}
```

Sort: `check_in` ascending, so stays inside 7 days come first. `urgent` is true when
`checkIn` is within 7 days (S4-015 step 6).

Errors: `400 INVALID_PAGINATION`, `404 MAPPING_NOT_FOUND`, `401`, `403`, `503`.

Audit: `mapping.crisis_listed`, entity `supplier_hotel_map`, `after {count}`.

### 2.9 `POST /api/operator/mapping/maps/:id/verify-bookings`

Crisis step 3. Asks the supplier which hotel each booking was actually made to.

Body:

```json
{ "bookingIds": ["e4f5a6b7-0000-4000-8000-000000000005"] }
```

`bookingIds` is optional; omitted means every affected booking. Unknown or foreign
booking ids are ignored, never reported as "does not exist" (no tenant leak).

Response `200`:

```json
{
  "items": [
    {
      "bookingId": "e4f5a6b7-0000-4000-8000-000000000005",
      "supplierReference": "HB-778812",
      "supplierHotelCode": "1234",
      "supplierHotelName": "Hotel Marina Azul",
      "outcome": "mismatch",
      "checkedAt": "2026-11-22T12:05:00.000Z"
    }
  ]
}
```

`outcome` is `match`, `mismatch` or `unknown`. A supplier without a booking-read API
answers `501 SUPPLIER_LOOKUP_UNSUPPORTED`; the operator then checks the supplier extranet
and records the repair through `release`. That manual step is an owner decision (Q12).

Rate limit: one call per booking, sequential, bounded by the supplier client timeout. No
retry loop.

Errors: `400 INVALID_BODY`, `404 MAPPING_NOT_FOUND`, `409 MAPPING_STATE_CONFLICT` (map is
not frozen), `501 SUPPLIER_LOOKUP_UNSUPPORTED`, `502 SUPPLIER_ERROR`,
`503 SUPPLIER_DISABLED`, `401`, `403`.

Audit: `mapping.bookings_verified`, `after {checked, match, mismatch, unknown}`. No guest
names in the audit detail (see Q14).

### 2.10 `GET /api/operator/mapping/alerts`

Query:

| Name | Type | Default | Rules |
| --- | --- | --- | --- |
| `status` | string | `open` | `open`, `resolved`, `all` |
| `kind` | string | none | `code_conflict`, `geo_conflict`, `price_outlier`, `code_changed`, `booking_rejected`, `customer_mismatch` |
| `severity` | string | none | `info`, `warn`, `urgent` |
| `limit` | integer | 50 | 1..100 |
| `offset` | integer | 0 | 0 or more |

Response `200`:

```json
{
  "items": [
    {
      "id": "a6b7c8d9-0000-4000-8000-000000000007",
      "kind": "price_outlier",
      "severity": "warn",
      "hotelMapId": "a0f1c2d3-0000-4000-8000-000000000001",
      "hotelId": "b1e2d3c4-0000-4000-8000-000000000002",
      "detail": { "observed": "41.20", "median": "118.00", "deviationPercent": -65 },
      "createdAt": "2026-11-22T06:00:00.000Z",
      "resolvedAt": null,
      "resolvedBy": null
    }
  ],
  "total": 2,
  "limit": 50,
  "offset": 0
}
```

Errors: `400 INVALID_FILTER`, `400 INVALID_PAGINATION`, `401`, `403`, `503`.

### 2.11 `POST /api/operator/mapping/alerts/:id/resolve`

Body:

```json
{ "note": "checked the supplier page" }
```

Response `200`:

```json
{
  "id": "a6b7c8d9-0000-4000-8000-000000000007",
  "resolvedBy": "c2f3e4d5-0000-4000-8000-000000000003",
  "resolvedAt": "2026-11-22T12:10:00.000Z"
}
```

Errors: `400 INVALID_BODY`, `404 ALERT_NOT_FOUND`, `409 ALERT_ALREADY_RESOLVED`, `401`,
`403`, `503`.

Audit: `mapping.alert_resolved`, `before {resolvedAt: null}`, `after {resolvedAt, note}`.

### 2.12 `GET /api/operator/mapping/maps/:id/rooms`

Query: `limit`, `offset` as in §0.6.

Response `200`:

```json
{
  "items": [
    {
      "supplierRoomCode": "DBL.ST",
      "supplierRoomName": "Double Standard",
      "ourRoomId": "b7c8d9e0-0000-4000-8000-000000000008",
      "ourRoomName": "Standard Double",
      "state": "mapped"
    }
  ],
  "total": 8,
  "limit": 50,
  "offset": 0
}
```

`state` is `mapped`, `unmapped` or `invalid` (the stored room no longer exists).

Errors: `404 MAPPING_NOT_FOUND`, `400 INVALID_PAGINATION`, `401`, `403`, `503`.

### 2.13 `PUT /api/operator/mapping/maps/:id/rooms/:supplierRoomCode`

Body:

```json
{ "roomId": "b7c8d9e0-0000-4000-8000-000000000008" }
```

`roomId: null` clears the mapping. The room must belong to the mapped hotel.

Rules: the hotel map must be `auto` or `approved`; mapping a room on a pending map makes
no sense and would imply a sale that is not allowed.

Response `200`:

```json
{
  "supplierRoomCode": "DBL.ST",
  "roomId": "b7c8d9e0-0000-4000-8000-000000000008",
  "ourRoomName": "Standard Double",
  "state": "mapped"
}
```

Errors: `400 INVALID_BODY`, `400 INVALID_ROOM_TARGET`, `404 MAPPING_NOT_FOUND`,
`404 SUPPLIER_ROOM_NOT_FOUND`, `409 MAPPING_STATE_CONFLICT`, `401`, `403`, `503`.

Audit: `mapping.room_mapped`, `before {roomId}`, `after {roomId}`; `after {roomId: null}`
for a clear.

### 2.14 `GET /api/operator/mapping/maps/:id/boards`

Query: `limit`, `offset` as in §0.6.

Response `200`:

```json
{
  "items": [
    {
      "supplierBoardCode": "BB",
      "supplierBoardName": "Bed & Breakfast",
      "boardName": "Bed & Breakfast",
      "boardKey": "bed breakfast",
      "state": "mapped"
    }
  ],
  "total": 3,
  "limit": 50,
  "offset": 0
}
```

Our side has no board table: `rate_plans.board_name` is free text. `boardKey` is
`b4b_norm(board_name)`, matching the engine doc's v1 recommendation (Q5 there).

Board maps are supplier-level in the engine schema, keyed
`(supplier_code, supplier_board_code)`. The map id only selects the supplier, so updating
through any map of the same supplier changes the same row. Room maps are per map.

Errors: `404 MAPPING_NOT_FOUND`, `400 INVALID_PAGINATION`, `401`, `403`, `503`.

### 2.15 `PUT /api/operator/mapping/maps/:id/boards/:supplierBoardCode`

Body:

```json
{ "boardName": "Bed & Breakfast" }
```

`boardName: null` clears the mapping. The name must be one of the hotel's existing
`rate_plans.board_name` values; a free-typed unknown name answers `400 INVALID_BOARD_TARGET`
so the map cannot point at a board that is never sold.

Rules: the hotel map must be `auto` or `approved`.

Response `200`:

```json
{
  "supplierBoardCode": "BB",
  "boardName": "Bed & Breakfast",
  "boardKey": "bed breakfast",
  "state": "mapped"
}
```

Errors: `400 INVALID_BODY`, `400 INVALID_BOARD_TARGET`, `404 MAPPING_NOT_FOUND`,
`404 SUPPLIER_BOARD_NOT_FOUND`, `409 MAPPING_STATE_CONFLICT`, `401`, `403`, `503`.

Audit: `mapping.board_mapped`, `before {boardName}`, `after {boardName}`.

## 3. Spec ID → test ID → file to create

Test IDs follow the existing suffix convention (`S1-110a`, `S1-113b`). Every file is new.
`Migration` says whether the test needs migration `A` (core mapping tables) or `B`
(alerts). Slice 2 needs data from A but no new migration.

| Spec ID | Test ID | Test file to create | Migration |
| --- | --- | --- | --- |
| S4-003 | S4-003a | `tests/server/mapping-queue.integration.test.ts` | A |
| S4-011 | S4-011a | `tests/server/mapping-queue.integration.test.ts` | A |
| S4-011 | S4-011b | `tests/server/mapping-queue.integration.test.ts` | A |
| S4-011 | S4-011c | `tests/server/mapping-queue.integration.test.ts` | A |
| S4-011 | S4-011d | `tests/server/mapping-queue.integration.test.ts` | A |
| S4-011 | S4-011e | `tests/server/mapping-room-board.integration.test.ts` | A |
| S4-011 | S4-011f | `tests/server/mapping-room-board.integration.test.ts` | A |
| S4-011 | S4-011g | `tests/server/mapping-routes-auth.test.ts` | A |
| S4-012 | S4-012a | `tests/server/mapping-sale-gate.integration.test.ts` | none (uses A) |
| S4-012 | S4-012b | `tests/server/mapping-sale-gate.integration.test.ts` | none (uses A) |
| S4-013 | S4-013a | `tests/server/mapping-notifications.integration.test.ts` | none (uses A) |
| S4-013 | S4-013b | `tests/server/mapping-notifications.integration.test.ts` | none (uses A) |
| S4-013 | S4-013c | `tests/server/mapping-notifications.integration.test.ts` | none (uses A) |
| S4-014 | S4-014a | `tests/server/mapping-alerts.integration.test.ts` | B |
| S4-014 | S4-014b | `tests/server/mapping-alerts.integration.test.ts` | B |
| S4-014 | S4-014c | `tests/server/mapping-alerts.integration.test.ts` | B |
| S4-014 | S4-014d | `tests/server/mapping-alerts.integration.test.ts` | B |
| S4-014 | S4-014e | `tests/server/mapping-alerts.integration.test.ts` | B |
| S4-015 | S4-015a | `tests/server/mapping-crisis.integration.test.ts` | B |
| S4-015 | S4-015b | `tests/server/mapping-crisis.integration.test.ts` | B |
| S4-015 | S4-015c | `tests/server/mapping-crisis.integration.test.ts` | B |
| S4-015 | S4-015d | `tests/server/mapping-crisis.integration.test.ts` | B |
| S4-015 | S4-015e | `tests/server/mapping-crisis.integration.test.ts` | B |

What each test asserts:

| Test ID | Assertion |
| --- | --- |
| S4-003a | Two supplier rows for the same hotel group produce one group; a suspicious pair lands in `pending`. |
| S4-011a | A GIATA/JP/supplier code hit writes `auto` with no queue row and no score requirement. |
| S4-011b | A mid-band score writes `pending`, and `GET /queue` returns it oldest first with the 3/7-day severity. |
| S4-011c | A low score writes no map row and the supplier hotel is not sellable. |
| S4-011d | `approve` moves `pending→approved` and writes `mapping.approved`; `reject` moves `pending→rejected` and writes `mapping.rejected`; both refuse a second decision with 409. |
| S4-011e | `PUT rooms/:code` sets and clears a room; a room from another hotel is `400 INVALID_ROOM_TARGET`; the audit holds before/after. |
| S4-011f | `PUT boards/:code` sets and clears a board; an unknown board name is `400 INVALID_BOARD_TARGET`. |
| S4-011g | Every route answers 403 for `master_agency`, `sub_agency` and an anonymous call; unknown ids are 404; `MAPPING_DISABLED` is 503. |
| S4-012a | A `pending`, `rejected` or `frozen` supplier row never appears in a search response; an `auto` mapped row does, with a real `hotel.id`. |
| S4-012b | Booking a quote for a map that is no longer `auto`/`approved` answers `409 MAPPING_NOT_SELLABLE` and creates no booking. |
| S4-013a | `GET /summary` counts 2-day as `info`, 4-day as `warn`, 8-day as `urgent`, with disjoint bands. |
| S4-013b | The daily worker enqueues one mail per operator per day and one `mapping.pending_notified` row per map; a second tick the same day sends nothing. |
| S4-013c | After approve or reject the map disappears from the next digest and the counter. |
| S4-014a | A second insert of the same `(source, code)` fails with 409 at the API boundary and writes an open `code_conflict` alert. |
| S4-014b | A stored coordinate/address contradiction raises one `geo_conflict` alert per map, not one per search. |
| S4-014c | An offer more than the configured % below the same hotel/room/board/stay median raises `price_outlier`. |
| S4-014d | A content-sync update that changes `supplier_hotel_code` or the governing code raises `code_changed` and keeps the old map for review. |
| S4-014e | A supplier booking response with "no record" raises `booking_rejected` on the map. |
| S4-015a | Freeze removes the offer from search immediately and keeps `hotel_id`. |
| S4-015b | `GET affected-bookings` lists the mapped hotel's supplier bookings sorted by check-in, with `urgent` true inside 7 days. |
| S4-015c | `verify-bookings` returns per-booking `match`/`mismatch`/`unknown` and `501` when the supplier has no read API. |
| S4-015d | `release` with a corrected hotel restores sale and writes `mapping.repaired` with the old and new hotel. |
| S4-015e | Freeze, list, verify and repair each write one audit row; the crisis list read writes exactly one `mapping.crisis_listed`. |

Existing tests that must stay green after the wiring: `tests/server/hotelbeds-search.integration.test.ts`,
`tests/server/hotelbeds-quote-booking.integration.test.ts`,
`tests/server/supplier-booking-state.integration.test.ts`, `tests/server/tenant-404-sweep.integration.test.ts`.

## 4. Three slices, one day each

Assumptions for the estimates:

- The migration SQL is reviewed and accepted as written in the engine doc. Writing the
  schema is part of the day, but arguing the model is not.
- No operator UI. This doc covers the API only. The queue screen, counters and crisis
  screen are separate UI slices.
- Tests are the red specs first, then the implementation, as the repo does elsewhere.

### Slice 1 — map maintenance and review decisions (1 day)

**Spec:** S4-003, S4-011. **Endpoints:** 2, 3, 4, 5, 12, 13, 14, 15.

**Migration A** (one file, number reserved by Claude):

- `hotel_external_codes`, `supplier_hotel_map`, `supplier_room_map`,
  `supplier_board_map` — exactly the engine doc §2.1-2.2 shapes.
- `supplier_hotel_map.last_notified_at timestamptz`, `supplier_hotel_map.notify_severity text`
  so slice 2 needs no second migration.
- `platform_settings.mapping_enabled boolean NOT NULL DEFAULT false`,
  `mapping_threshold_auto numeric NOT NULL DEFAULT 85`,
  `mapping_threshold_pending numeric NOT NULL DEFAULT 55`,
  `mapping_price_outlier_percent numeric NOT NULL DEFAULT 40` (used in slice 3).

**Files and symbols:**

| File | Symbols |
| --- | --- |
| `server/suppliers/mapping/score.ts` | `ScoreInput`, `ScoreBreakdown`, `scoreCandidate` |
| `server/suppliers/mapping/match.ts` | `MatchResult`, `matchSupplierHotel` (code first, then score) |
| `server/suppliers/mapping/routes.ts` | `mappingRouter`, `requireMappingEnabled`, `listQueue`, `getMap`, `approveMap`, `rejectMap`, `listRoomMaps`, `putRoomMap`, `listBoardMaps`, `putBoardMap` |
| `server/app.ts` | `app.use(mappingRouter)` next to `hotelbedsTestBookingRouter` |

**Tests:** `mapping-queue.integration.test.ts`, `mapping-room-board.integration.test.ts`,
`mapping-routes-auth.test.ts` (S4-003a, S4-011a..g).

**Done when:** a mocked content-sync row can be auto-matched, queued or ignored; queue and
detail render the contract above; approve/reject and room/board maps write audit rows; the
role sweep is green. Nothing is sold yet, so this slice cannot break search.

### Slice 2 — sale gate and pending digest (1 day)

**Spec:** S4-012, S4-013. **Endpoints:** 1. **No migration** (slice 1 carries the columns).

**Files and symbols:**

| File | Symbols |
| --- | --- |
| `server/suppliers/mapping/sells.ts` | `sells`, `sellableMapFor`, `sellableSupplierCodes` |
| `server/suppliers/mapping/notify.ts` | `PendingDigest`, `buildPendingDigest`, `runPendingNotify`, `startMappingNotifyWorker` |
| `server/suppliers/mapping/routes.ts` | add `getSummary` |
| `server/app.ts` | filter supplier offers through `sells`; guard a mapped-supplier booking with `409 MAPPING_NOT_SELLABLE` |
| `server/app.ts` (`app.listen`) | `startMappingNotifyWorker()` beside `startMailWorker()` |

Gate rule: only `auto` and `approved` sell. `pending`, `rejected`, `frozen` and a missing
map never enter the result set. Mapped rows get `source: "mapped_supplier"` and a real
`hotel_id`, so they join `chooseWinners`; today's Hotelbeds TEST path keeps
`source: "supplier"` and stays operator-only.

The digest reuses `enqueueMail` + `processOutbox`. It runs at most once per UTC day,
guarded by the newest `mapping.pending_notified` audit row or a worker KV row. One mail
per operator, plus one audit row per included map.

**Tests:** `mapping-sale-gate.integration.test.ts` (S4-012a/b),
`mapping-notifications.integration.test.ts` (S4-013a/b/c).

**Done when:** search and booking obey `sells`; the counter and the daily mail are green;
approve/reject stops the mail; existing Hotelbeds search tests are unchanged.

### Slice 3 — alerts, freeze and crisis repair (1 day)

**Spec:** S4-014, S4-015. **Endpoints:** 6, 7, 8, 9, 10, 11. **Migration B** (alerts only).

**Migration B:** `hotel_mapping_alerts` exactly as in engine doc §2.3. No number here;
Claude reserves it.

**Files and symbols:**

| File | Symbols |
| --- | --- |
| `server/suppliers/mapping/alerts.ts` | `AlertKind`, `raiseAlert`, `detectGeoConflict`, `detectPriceOutlier`, `detectCodeChanged`, `detectBookingRejected` |
| `server/suppliers/mapping/crisis.ts` | `freezeMap`, `releaseMap`, `affectedBookings`, `verifyBookings` |
| `server/suppliers/mapping/routes.ts` | add `freezeMapRoute`, `releaseMapRoute`, `listAffectedBookings`, `verifyBookingsRoute`, `listAlerts`, `resolveAlert` |
| `server/app.ts` | price-outlier producer in the winner pass; booking-rejected producer; route mount |
| `server/suppliers/hotelbeds/content-sync.ts` | `detectCodeChanged` on each changed row |
| `server/suppliers/hotelbeds/client.ts` (or a read adapter) | booking read-back call used by `verifyBookings` |

Producers fire once per condition, not once per request: a unique open-alert check on
`(kind, hotel_map_id)` keeps the queue quiet.

**Tests:** `mapping-alerts.integration.test.ts` (S4-014a..e),
`mapping-crisis.integration.test.ts` (S4-015a..e).

**Done when:** freeze pulls the offer and lists bookings; release repairs and restores
sale; the five S4-014 signals each create one alert; resolving an alert is audited.

If the day runs short, endpoint 9 (`verify-bookings`) can land as `501
SUPPLIER_LOOKUP_UNSUPPORTED` and follow in a small change. Endpoints 6, 7, 8, 10 and 11
are the minimum for S4-015, because they are the freeze, list, repair and alert loop.

### Dependency order

```
Slice 1  (A: tables + queue + decisions + room/board)
   └─ Slice 2  (sale gate + digest; reads A's states)
        └─ Slice 3  (B: alerts + freeze/crisis; needs the gate to "pull from sale")
```

Do not start slice 2 before slice 1 is merged: the gate reads `supplier_hotel_map`, and a
gate without the queue would hide hotels with no way to approve them. Do not start slice 3
before slice 2: freeze is only meaningful once the gate can sell mapped offers.

## 5. Open questions for the owner (business only)

These are policy, money, ownership and legal questions. None of them is an API design
detail. Recommendations are proposals, not decisions.

1. **Q1 — who may decide?** Is a mapping approved by the platform owner only, or may
   `back_office` approve and reject too? The draft assumes both platform roles. If the
   owner wants one pair of eyes, say so and the role guard changes to `system_admin`.
2. **Q2 — four-eyes review?** A wrong approval can sell the wrong hotel. Does a mapping
   that was once rejected require a second person to approve, or is one decision enough?
3. **Q3 — does a rejection expire?** When the supplier later changes the name, address or
   code of a rejected hotel, does it return to the queue, or stay rejected forever? The
   draft keeps the rejection until an operator reopens it.
4. **Q4 — who may freeze a live mapping?** Freeze stops sales and touches live agency
   bookings. The same platform roles as approve, or the owner only?
5. **Q5 — who talks to the affected agencies?** Crisis step 4 sends a notification and
   either corrects the voucher or offers an alternative. Is that the operator's job, the
   DMC's job, or both? The draft exposes the data; it does not choose a sender.
6. **Q6 — who receives the pending digest?** The platform owner only, the DMC that owns
   the candidate hotel, or both? The draft assumes the platform operator, panel counter
   plus e-mail (S4-013 says "operatöre").
7. **Q7 — low score: shadow hotel or list?** The spec says a low score "counts as a new
   hotel". Is that (a) a shadow `hotels` row or (b) a "new supplier hotels" list with no
   row? The engine doc recommends (b). This changes whether the API has a "create hotel
   from supplier" action.
8. **Q8 — owner agency for a new hotel.** If a supplier hotel becomes a real `hotels` row,
   which agency owns it? The platform operator is the only neutral choice, but that agency
   must be named or configured.
9. **Q9 — code licence.** GIATA or Juniper? The API works with supplier codes alone, so
   the owner can launch without either licence. Confirm whether supplier-only codes are
   acceptable for the first release.
10. **Q10 — thresholds.** The draft starts at 85 (auto), 55 (pending) and 40% (price
    outlier). Confirm the numbers or make them operator-tunable from day one. They are
    settings, so the API does not change.
11. **Q11 — `hotels.status` versus map state.** May a mapping force an inactive hotel back
    to `active` for supplier sale, or does the sale gate read map state only? Today the
    search gate requires `hotels.status='active'`.
12. **Q12 — room/board mapping authority.** Operator only, or may a DMC propose mappings
    for the hotels it owns? The draft is operator-only.
13. **Q13 — supplier read-back coverage.** Crisis step 3 needs "which hotel did the
    supplier actually book". Which suppliers expose that read API? For the rest, is the
    manual extranet check plus `release` acceptable (this doc's fallback)?
14. **Q14 — guest data in audit.** S4-015 asks for the affected guest list. May guest
    names be stored in the audit `after` payload, or only booking ids, with names shown
    only in the operator response? Recommendation: ids only, for KVKK/GDPR (S4.6 already
    says query logs carry no personal data).
15. **Q15 — test environment.** Confirm that the mapping API stays `MAPPING_DISABLED` in
    Hotelbeds TEST and staging, and that no real map rows exist before a live supplier
    contract (S4.14).

## 6. OpenAPI 3.1 sketch (informative)

The YAML below is a draft, not a served document. It mirrors §2 and is meant to become
`docs/api/mapping-operator.openapi.yaml` when the slices start, if Claude wants a separate
machine-readable file. Server URL is relative because the router lives on the same origin.

```yaml
openapi: 3.1.0
info:
  title: BED4BOOK operator mapping API (draft)
  version: 0.1.0-draft
  description: S4.5 hotel mapping operator surface. Analysis draft for issue #475.
servers:
  - url: /
security:
  - sessionCookie: []
  - bearerAuth: []
paths:
  /api/operator/mapping/summary:
    get:
      operationId: getMappingSummary
      summary: Panel counter for pending, frozen and open alerts.
      responses:
        "200":
          description: Counter
          content:
            application/json:
              schema: { $ref: "#/components/schemas/MappingSummary" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/queue:
    get:
      operationId: listMappingQueue
      summary: Pending or frozen mapping rows, oldest first by default.
      parameters:
        - { name: state, in: query, schema: { type: string, enum: [pending, frozen], default: pending } }
        - { name: supplierCode, in: query, schema: { type: string, maxLength: 40 } }
        - { name: minAgeDays, in: query, schema: { type: integer, minimum: 0 } }
        - { name: sort, in: query, schema: { type: string, enum: [age_desc, age_asc, score_desc], default: age_desc } }
        - $ref: "#/components/parameters/Limit"
        - $ref: "#/components/parameters/Offset"
      responses:
        "200":
          description: Queue page
          content:
            application/json:
              schema: { $ref: "#/components/schemas/MappingQueuePage" }
        "400": { $ref: "#/components/responses/BadRequest" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/maps/{id}:
    get:
      operationId: getMappingMap
      summary: One mapping row with scored candidates.
      parameters:
        - $ref: "#/components/parameters/MapId"
      responses:
        "200":
          description: Mapping detail
          content:
            application/json:
              schema: { $ref: "#/components/schemas/MappingDetail" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "404": { $ref: "#/components/responses/NotFound" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/maps/{id}/approve:
    post:
      operationId: approveMapping
      summary: Approve a pending mapping.
      parameters:
        - $ref: "#/components/parameters/MapId"
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: "#/components/schemas/DecisionBody" }
      responses:
        "200":
          description: Approved mapping
          content:
            application/json:
              schema: { $ref: "#/components/schemas/MappingDecision" }
        "400": { $ref: "#/components/responses/BadRequest" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "404": { $ref: "#/components/responses/NotFound" }
        "409": { $ref: "#/components/responses/Conflict" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/maps/{id}/reject:
    post:
      operationId: rejectMapping
      summary: Reject a pending mapping.
      parameters:
        - $ref: "#/components/parameters/MapId"
      requestBody:
        required: false
        content:
          application/json:
            schema: { $ref: "#/components/schemas/ReasonBody" }
      responses:
        "200":
          description: Rejected mapping
          content:
            application/json:
              schema: { $ref: "#/components/schemas/MappingDecision" }
        "400": { $ref: "#/components/responses/BadRequest" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "404": { $ref: "#/components/responses/NotFound" }
        "409": { $ref: "#/components/responses/Conflict" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/maps/{id}/freeze:
    post:
      operationId: freezeMapping
      summary: Pull a live mapping and its offer from sale.
      parameters:
        - $ref: "#/components/parameters/MapId"
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: "#/components/schemas/ReasonBody" }
      responses:
        "200":
          description: Frozen mapping with affected counts
          content:
            application/json:
              schema: { $ref: "#/components/schemas/MappingFreeze" }
        "400": { $ref: "#/components/responses/BadRequest" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "404": { $ref: "#/components/responses/NotFound" }
        "409": { $ref: "#/components/responses/Conflict" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/maps/{id}/release:
    post:
      operationId: releaseMapping
      summary: Repair a frozen mapping, optionally with a corrected hotel.
      parameters:
        - $ref: "#/components/parameters/MapId"
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: "#/components/schemas/ReleaseBody" }
      responses:
        "200":
          description: Repaired mapping
          content:
            application/json:
              schema: { $ref: "#/components/schemas/MappingDecision" }
        "400": { $ref: "#/components/responses/BadRequest" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "404": { $ref: "#/components/responses/NotFound" }
        "409": { $ref: "#/components/responses/Conflict" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/maps/{id}/affected-bookings:
    get:
      operationId: listAffectedBookings
      summary: Crisis step 2, bookings that reference the mapped hotel.
      parameters:
        - $ref: "#/components/parameters/MapId"
        - $ref: "#/components/parameters/Limit"
        - $ref: "#/components/parameters/Offset"
      responses:
        "200":
          description: Affected bookings page
          content:
            application/json:
              schema: { $ref: "#/components/schemas/AffectedBookingPage" }
        "400": { $ref: "#/components/responses/BadRequest" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "404": { $ref: "#/components/responses/NotFound" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/maps/{id}/verify-bookings:
    post:
      operationId: verifyMappedBookings
      summary: Crisis step 3, ask the supplier which hotel was booked.
      parameters:
        - $ref: "#/components/parameters/MapId"
      requestBody:
        required: false
        content:
          application/json:
            schema: { $ref: "#/components/schemas/VerifyBookingsBody" }
      responses:
        "200":
          description: Supplier read-back results
          content:
            application/json:
              schema: { $ref: "#/components/schemas/VerifyBookingsResult" }
        "400": { $ref: "#/components/responses/BadRequest" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "404": { $ref: "#/components/responses/NotFound" }
        "409": { $ref: "#/components/responses/Conflict" }
        "501":
          description: Supplier has no booking read API
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Error" }
        "502":
          description: Supplier error
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Error" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/alerts:
    get:
      operationId: listMappingAlerts
      summary: Suspicious-mapping alerts.
      parameters:
        - { name: status, in: query, schema: { type: string, enum: [open, resolved, all], default: open } }
        - { name: kind, in: query, schema: { type: string, enum: [code_conflict, geo_conflict, price_outlier, code_changed, booking_rejected, customer_mismatch] } }
        - { name: severity, in: query, schema: { type: string, enum: [info, warn, urgent] } }
        - $ref: "#/components/parameters/Limit"
        - $ref: "#/components/parameters/Offset"
      responses:
        "200":
          description: Alert page
          content:
            application/json:
              schema: { $ref: "#/components/schemas/AlertPage" }
        "400": { $ref: "#/components/responses/BadRequest" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/alerts/{id}/resolve:
    post:
      operationId: resolveMappingAlert
      summary: Close an alert.
      parameters:
        - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
      requestBody:
        required: false
        content:
          application/json:
            schema: { $ref: "#/components/schemas/ReasonBody" }
      responses:
        "200":
          description: Resolved alert
          content:
            application/json:
              schema: { $ref: "#/components/schemas/AlertResolution" }
        "400": { $ref: "#/components/responses/BadRequest" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "404": { $ref: "#/components/responses/NotFound" }
        "409": { $ref: "#/components/responses/Conflict" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/maps/{id}/rooms:
    get:
      operationId: listRoomMaps
      summary: Supplier room codes with our room mapping.
      parameters:
        - $ref: "#/components/parameters/MapId"
        - $ref: "#/components/parameters/Limit"
        - $ref: "#/components/parameters/Offset"
      responses:
        "200":
          description: Room map page
          content:
            application/json:
              schema: { $ref: "#/components/schemas/RoomMapPage" }
        "400": { $ref: "#/components/responses/BadRequest" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "404": { $ref: "#/components/responses/NotFound" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/maps/{id}/rooms/{supplierRoomCode}:
    put:
      operationId: putRoomMap
      summary: Set or clear one room mapping.
      parameters:
        - $ref: "#/components/parameters/MapId"
        - { name: supplierRoomCode, in: path, required: true, schema: { type: string } }
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: "#/components/schemas/RoomMapBody" }
      responses:
        "200":
          description: Room map row
          content:
            application/json:
              schema: { $ref: "#/components/schemas/RoomMap" }
        "400": { $ref: "#/components/responses/BadRequest" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "404": { $ref: "#/components/responses/NotFound" }
        "409": { $ref: "#/components/responses/Conflict" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/maps/{id}/boards:
    get:
      operationId: listBoardMaps
      summary: Supplier board codes with our board mapping.
      parameters:
        - $ref: "#/components/parameters/MapId"
        - $ref: "#/components/parameters/Limit"
        - $ref: "#/components/parameters/Offset"
      responses:
        "200":
          description: Board map page
          content:
            application/json:
              schema: { $ref: "#/components/schemas/BoardMapPage" }
        "400": { $ref: "#/components/responses/BadRequest" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "404": { $ref: "#/components/responses/NotFound" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
  /api/operator/mapping/maps/{id}/boards/{supplierBoardCode}:
    put:
      operationId: putBoardMap
      summary: Set or clear one board mapping.
      parameters:
        - $ref: "#/components/parameters/MapId"
        - { name: supplierBoardCode, in: path, required: true, schema: { type: string } }
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: "#/components/schemas/BoardMapBody" }
      responses:
        "200":
          description: Board map row
          content:
            application/json:
              schema: { $ref: "#/components/schemas/BoardMap" }
        "400": { $ref: "#/components/responses/BadRequest" }
        "401": { $ref: "#/components/responses/Unauthenticated" }
        "403": { $ref: "#/components/responses/Forbidden" }
        "404": { $ref: "#/components/responses/NotFound" }
        "409": { $ref: "#/components/responses/Conflict" }
        "503": { $ref: "#/components/responses/MappingDisabled" }
components:
  securitySchemes:
    sessionCookie:
      type: apiKey
      in: cookie
      name: b4b_session
    bearerAuth:
      type: http
      scheme: bearer
  parameters:
    MapId:
      name: id
      in: path
      required: true
      schema: { type: string, format: uuid }
    Limit:
      name: limit
      in: query
      schema: { type: integer, minimum: 1, maximum: 100, default: 50 }
    Offset:
      name: offset
      in: query
      schema: { type: integer, minimum: 0, default: 0 }
  responses:
    BadRequest:
      description: Invalid body, filter or pagination
      content:
        application/json:
          schema: { $ref: "#/components/schemas/Error" }
    Unauthenticated:
      description: Missing or expired session
      content:
        application/json:
          schema: { $ref: "#/components/schemas/Error" }
    Forbidden:
      description: Role is not system_admin or back_office
      content:
        application/json:
          schema: { $ref: "#/components/schemas/Error" }
    NotFound:
      description: Unknown or malformed id
      content:
        application/json:
          schema: { $ref: "#/components/schemas/Error" }
    Conflict:
      description: Illegal state transition or code conflict
      content:
        application/json:
          schema: { $ref: "#/components/schemas/Error" }
    MappingDisabled:
      description: Mapping is switched off in this environment
      content:
        application/json:
          schema: { $ref: "#/components/schemas/Error" }
  schemas:
    Error:
      type: object
      required: [error]
      properties:
        error: { type: string }
      additionalProperties: true
    SupplierHotel:
      type: object
      properties:
        name: { type: string }
        destinationCode: { type: [string, "null"] }
        address: { type: [string, "null"] }
        latitude: { type: [number, "null"] }
        longitude: { type: [number, "null"] }
        categoryCode: { type: [string, "null"] }
        lastUpdate: { type: string, format: date-time }
    Candidate:
      type: object
      properties:
        hotelId: { type: string, format: uuid }
        name: { type: string }
        location: { type: string }
        category: { type: [string, "null"] }
        score: { type: [number, "null"] }
        distanceMeters: { type: [number, "null"] }
        nameSimilarity: { type: [number, "null"] }
    MappingQueueItem:
      type: object
      properties:
        id: { type: string, format: uuid }
        state: { type: string, enum: [pending, frozen] }
        matchKind: { type: string, enum: [code, score, manual] }
        score: { type: [number, "null"] }
        supplierCode: { type: string }
        supplierHotelCode: { type: string }
        supplierHotel: { $ref: "#/components/schemas/SupplierHotel" }
        candidate: { oneOf: [{ $ref: "#/components/schemas/Candidate" }, { type: "null" }] }
        mappedHotel: { oneOf: [{ $ref: "#/components/schemas/Candidate" }, { type: "null" }] }
        createdAt: { type: string, format: date-time }
        ageDays: { type: integer }
        severity: { type: string, enum: [info, warn, urgent] }
    MappingSummary:
      type: object
      properties:
        pending: { type: integer }
        pendingWarn3d: { type: integer }
        pendingUrgent7d: { type: integer }
        frozen: { type: integer }
        openAlerts: { type: integer }
        lastNotifiedAt: { type: [string, "null"], format: date-time }
    MappingQueuePage:
      type: object
      properties:
        items:
          type: array
          items: { $ref: "#/components/schemas/MappingQueueItem" }
        total: { type: integer }
        limit: { type: integer }
        offset: { type: integer }
    MappingDetail:
      type: object
      properties:
        id: { type: string, format: uuid }
        state: { type: string, enum: [pending, auto, approved, rejected, frozen] }
        matchKind: { type: string, enum: [code, score, manual] }
        score: { type: [number, "null"] }
        supplier:
          type: object
          properties:
            code: { type: string }
            hotelCode: { type: string }
        mappedHotel: { oneOf: [{ $ref: "#/components/schemas/Candidate" }, { type: "null" }] }
        candidates:
          type: array
          items: { $ref: "#/components/schemas/Candidate" }
        rooms:
          type: object
          properties:
            total: { type: integer }
            mapped: { type: integer }
        boards:
          type: object
          properties:
            total: { type: integer }
            mapped: { type: integer }
        decidedBy: { type: [string, "null"], format: uuid }
        decidedAt: { type: [string, "null"], format: date-time }
        frozenReason: { type: [string, "null"] }
        createdAt: { type: string, format: date-time }
        updatedAt: { type: string, format: date-time }
    DecisionBody:
      type: object
      properties:
        hotelId: { type: string, format: uuid }
        note: { type: string, maxLength: 500 }
    ReasonBody:
      type: object
      properties:
        reason: { type: string, maxLength: 500 }
    ReleaseBody:
      type: object
      required: [reason]
      properties:
        hotelId: { type: string, format: uuid }
        reason: { type: string, maxLength: 500 }
    MappingDecision:
      type: object
      properties:
        id: { type: string, format: uuid }
        state: { type: string, enum: [approved, rejected] }
        mappedHotel: { oneOf: [{ $ref: "#/components/schemas/Candidate" }, { type: "null" }] }
        decidedBy: { type: string, format: uuid }
        decidedAt: { type: string, format: date-time }
    MappingFreeze:
      type: object
      properties:
        id: { type: string, format: uuid }
        state: { type: string, enum: [frozen] }
        frozenReason: { type: string }
        affectedBookings: { type: integer }
        urgentBookings: { type: integer }
    AffectedBooking:
      type: object
      properties:
        bookingId: { type: string, format: uuid }
        bookingNo: { type: string }
        agencyId: { type: string, format: uuid }
        agencyName: { type: string }
        checkIn: { type: string, format: date }
        checkOut: { type: string, format: date }
        guestNames:
          type: array
          items: { type: string }
        supplierReference: { type: [string, "null"] }
        supplierState: { type: [string, "null"] }
        urgent: { type: boolean }
    AffectedBookingPage:
      type: object
      properties:
        items:
          type: array
          items: { $ref: "#/components/schemas/AffectedBooking" }
        total: { type: integer }
        limit: { type: integer }
        offset: { type: integer }
    VerifyBookingsBody:
      type: object
      properties:
        bookingIds:
          type: array
          items: { type: string, format: uuid }
    VerifyBookingsResult:
      type: object
      properties:
        items:
          type: array
          items:
            type: object
            properties:
              bookingId: { type: string, format: uuid }
              supplierReference: { type: [string, "null"] }
              supplierHotelCode: { type: [string, "null"] }
              supplierHotelName: { type: [string, "null"] }
              outcome: { type: string, enum: [match, mismatch, unknown] }
              checkedAt: { type: string, format: date-time }
    Alert:
      type: object
      properties:
        id: { type: string, format: uuid }
        kind:
          type: string
          enum: [code_conflict, geo_conflict, price_outlier, code_changed, booking_rejected, customer_mismatch]
        severity: { type: string, enum: [info, warn, urgent] }
        hotelMapId: { type: [string, "null"], format: uuid }
        hotelId: { type: [string, "null"], format: uuid }
        detail: { type: object, additionalProperties: true }
        createdAt: { type: string, format: date-time }
        resolvedAt: { type: [string, "null"], format: date-time }
        resolvedBy: { type: [string, "null"], format: uuid }
    AlertPage:
      type: object
      properties:
        items:
          type: array
          items: { $ref: "#/components/schemas/Alert" }
        total: { type: integer }
        limit: { type: integer }
        offset: { type: integer }
    AlertResolution:
      type: object
      properties:
        id: { type: string, format: uuid }
        resolvedBy: { type: string, format: uuid }
        resolvedAt: { type: string, format: date-time }
    RoomMap:
      type: object
      properties:
        supplierRoomCode: { type: string }
        supplierRoomName: { type: [string, "null"] }
        ourRoomId: { type: [string, "null"], format: uuid }
        ourRoomName: { type: [string, "null"] }
        state: { type: string, enum: [mapped, unmapped, invalid] }
    RoomMapPage:
      type: object
      properties:
        items:
          type: array
          items: { $ref: "#/components/schemas/RoomMap" }
        total: { type: integer }
        limit: { type: integer }
        offset: { type: integer }
    RoomMapBody:
      type: object
      properties:
        roomId: { type: [string, "null"], format: uuid }
    BoardMap:
      type: object
      properties:
        supplierBoardCode: { type: string }
        supplierBoardName: { type: [string, "null"] }
        boardName: { type: [string, "null"] }
        boardKey: { type: [string, "null"] }
        state: { type: string, enum: [mapped, unmapped, invalid] }
    BoardMapPage:
      type: object
      properties:
        items:
          type: array
          items: { $ref: "#/components/schemas/BoardMap" }
        total: { type: integer }
        limit: { type: integer }
        offset: { type: integer }
    BoardMapBody:
      type: object
      properties:
        boardName: { type: [string, "null"] }
```

## 7. Verification of this document

Docs-only change. No server suite is needed (per the lane rules). The YAML appendix was
extracted to a temporary file and checked with:

```bash
uv tool run --quiet --from openapi-spec-validator openapi-spec-validator /tmp/mapping-operator.openapi.yaml
```

It is a draft: the checks are structural, not a promise that every response is built.
