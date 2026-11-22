# API OUT v1 — contract vs. code map (#242, step 2)

Draft analysis for `docs/api/bed4book-api-v1.openapi.yaml`. It maps each operation in the
OpenAPI draft to the code that exists today, records the gap, and ends with the open
questions the owner must answer before implementation starts (S4.3, S4.12, G13–G15).

The draft is **not implemented**. No `/v1` route exists. The code below is the internal
`/api/*` surface the outbound API would have to wrap. Line numbers come from
`docs/CODEMAP.md` (`source-commit 6bed0ebf`) and `server/app.ts` at branch head.

## Summary

| # | Operation (`operationId`) | Contract path | Code today | Status |
| --- | --- | --- | --- | --- |
| 1 | `listContentHotels` | `GET /content/hotels` | `server/app.ts:221` `GET /api/agency/hotels` | partial |
| 2 | `getContentHotel` | `GET /content/hotels/{hotelId}` | none (row from same query) | missing |
| 3 | `searchAvailability` | `POST /search` | `server/app.ts:409` `POST /api/agency/searches` | partial (rename + fields) |
| 4 | `getQuote` | `GET /quotes/{quoteId}` | `server/quotes.ts` `verifyQuote` only | missing route |
| 5 | `cancelQuote` | `DELETE /quotes/{quoteId}` | none | missing (no quote state) |
| 6 | `createBooking` | `POST /bookings` | `server/app.ts:767` `POST /api/agency/bookings` | partial |
| 7 | `listBookings` | `GET /bookings` | `server/app.ts:990` `GET /api/agency/bookings` | partial |
| 8 | `getBooking` | `GET /bookings/{bookingId}` | `server/app.ts:1098` `GET /api/agency/bookings/:id` | partial |
| 9 | `cancelBooking` | `POST /bookings/{bookingId}/cancel` | `server/app.ts:1107` `POST /api/agency/bookings/:id/cancel` | partial |

Cross-cutting gap, every operation: **auth, error envelope, rate limit, request id**
(see §10–§13). Those four are the largest distance between draft and code.

## 1. `listContentHotels` — `GET /content/hotels`

**Code:** `server/app.ts:221`, `GET /api/agency/hotels`, `authenticate` + `roles("sub_agency")`
+ `requireAgency`.

Query:

```sql
SELECT DISTINCT h.id, h.name, h.location, h.category, h.description, h.amenities, h.images
  FROM hotels h JOIN effective_agency_sales($1) s ON s.hotel_id = h.id
 WHERE s.agency_id = $1 AND s.active = true AND h.status = 'active'
 ORDER BY h.name
```

Then `res.json({ items: result.rows })`.

**Gaps**

- No paging: the contract wants `limit`, `cursor`, `hasMore`, `nextCursor`. The code returns
  every sellable hotel in one `items` array.
- No `updatedSince` incremental pull. `hotels` has no `updated_at` column surfaced here, so
  the filter cannot be built without a migration.
- Contract `HotelContent` needs `updatedAt` and `rooms`; the code returns neither. `rooms`
  is a separate `rooms` join.
- Response key is `items`, which matches `ContentPage.items` — good. `hasMore`/`nextCursor`
  are absent.

## 2. `getContentHotel` — `GET /content/hotels/{hotelId}`

**Code:** none. There is no single-hotel content route. `GET /api/backoffice/hotels/:id`
(`server/app.ts:1172` region) is back-office scoped, not buyer scoped.

**Gaps:** whole route missing. Needs buyer-scoped lookup through `effective_agency_sales`
so a hotel the account may not sell is `404 PRODUCT_NOT_FOUND`, never `403`.

## 3. `searchAvailability` — `POST /search`

**Code:** `server/app.ts:409`, `POST /api/agency/searches`, `roles("sub_agency", "system_admin")`.

Behaviour that already matches the contract intent:

- Read-only. Comment at `server/app.ts:230` states it writes no booking and holds no
  inventory.
- One winner per equivalence key via `chooseWinners`; losers are not returned.
- Signed, opaque quote id from `signQuote` (`server/quotes.ts:54`, AES-256-GCM, `q3.` prefix,
  30-minute TTL `QUOTE_TTL_SECONDS`).
- Zero results answer is `200` with an empty list, not `404` (code appends to `results`).
- `page`/`limit` validated 1..100, `400 INVALID_PAGINATION` on bad input.
- Nationality pricing and contract eligibility filter before pricing.
- No DMC/supplier identity in the buyer fields; supplier TEST offers are operator-only
  (`supplier_test === "hotelbeds"`, `system_admin`).

**Gaps**

1. **Response key.** Contract `SearchResponse.offers`; code returns `{ results, pagination }`.
   Rename or map needed.
2. **`expiresAt` missing.** The quote TTL lives *inside* the signed token (`exp`,
   `server/quotes.ts:6,55`). The response never exposes `expiresAt`, which the contract
   requires on every `Offer`.
3. **Pagination shape.** Code `{ page, limit, total, hasMore }` matches
   `Pagination` — good. `total` counts `filteredWinners`, not `offers.length` (supplier rows
   appended after paging are not counted). Confirm intended semantics.
4. **`paymentTerms`/`cancellationPolicy`** are copied raw from `rate_plans`; contract marks
   them free-form. OK for v1.
5. **`NOT_AVAILABLE` never raised by search** (search just filters). The code that raises it
   would be booking-time. Confirm the contract does not imply search returns 409.
6. Supplier TEST rows in `results` carry `source: "supplier"`. Contract forbids any supplier
   field. These are operator-only today; the buyer path must never include them.

## 4. `getQuote` — `GET /quotes/{quoteId}`

**Code:** `server/quotes.ts` `verifyQuote` (line 64) can decrypt and check expiry. No HTTP
route calls it for a read.

**Gaps**

- Route missing (`GET`, buyer-scoped).
- Contract `Quote.status` enum is `valid | expired | cancelled | consumed`. The token is
  stateless: it can answer `valid` or `expired`. `cancelled` and `consumed` have no storage,
  so those states cannot be reported without new state (see §5 and Q5).

## 5. `cancelQuote` — `DELETE /quotes/{quoteId}`

**Code:** none. No quote registry, no cancellation flag.

**Gaps**

- Route missing.
- Contract says a quote "holds no inventory, so cancelling frees nothing"; it only makes
  later booking fail with `QUOTE_CANCELLED`, and cancel is idempotent (`204` twice). A
  stateless signed token cannot express "cancelled" — this needs a small quote-state table
  or must be dropped from v1.

## 6. `createBooking` — `POST /bookings`

**Code:** `server/app.ts:767`, `POST /api/agency/bookings`, `roles("sub_agency")` +
`requireAgency`.

Matching behaviour:

- **`Idempotency-Key` required**, `400 IDEMPOTENCY_KEY_REQUIRED` when missing or > 128 chars
  (`server/app.ts:769`). Matches contract code and 128 limit.
- Stored in `idempotency_keys(agency_id, key, response, request_hash)`. Same key + same body
  replays; same key + different body throws `422 IDEMPOTENCY_KEY_REUSED` (`server/app.ts:823`).
- Quote is revalidated: `verifyQuote`, occupancy match (`QUOTE_OCCUPANCY_MISMATCH`),
  nationality match (`QUOTE_NATIONALITY_MISMATCH`), re-reads publication, contract
  eligibility, FX, and price; any drift is `409 PRICE_CHANGED`.
- Allotment decremented atomically per night (`reserveNights`); a draft does not consume it.

**Gaps**

1. **Status vocabulary.** Code statuses are
   `draft | awaiting_credit_approval | pending | approved | rejected | cancelled`
   (`server/app.ts:845`, `server/booking-transition.ts`). Contract enum is
   `processing | confirmed | cancelled | failed`. These do not line up: internal `pending`
   is not external `processing`, and `approved` is not `confirmed`. A mapping layer is
   required.
2. **HTTP status.** Code always answers `201` (`res.status(result.status)` with `status: 201`).
   Contract distinguishes `201 confirmed` from `202 processing` and forbids `201` while a
   supplier confirmation is pending.
3. **Credit limit.** When credit is exceeded the code creates the booking with status
   `awaiting_credit_approval` and returns `201`. Contract wants `409 CREDIT_APPROVAL_REQUIRED`
   (not automatically approved) or a `202 processing` shape. Behaviour differs; see Q4.
4. **`customerReference`.** The contract stores it, returns it on reads, and searches it with
   `GET /bookings?customerReference=`. The create path validates only `quoteId` + `guest`
   (`server/app.ts:772`); `customerReference` is never read. Only `supplier_bookings.customer_ref`
   exists for operator TEST flow. Not implemented for the buyer path.
5. **`202` / 15-second semantics.** No supplier submit is in this route, so there is no
   "unresolved confirmation → processing" branch. The contract's timing rule has no code yet.
6. **Draft flag.** Internal `draft: true` creates a `draft` booking. The contract has no
   draft concept; confirm drafts stay internal and are never exposed over v1.
7. Response body is `{ id, bookingNo, status, total, currency, payment }`; contract `Booking`
   wants `bookingId, bookingNumber, stay, price, hotel, room, ...`. Field renames + enrichment.

## 7. `listBookings` — `GET /bookings`

**Code:** `server/app.ts:990`, `GET /api/agency/bookings`.

```sql
SELECT b.id, b.booking_no, b.status, b.check_in, b.check_out, b.room_count, b.total,
       b.currency, b.created_at, h.name AS hotel_name
  FROM bookings b JOIN hotels h ON h.id = b.hotel_id
 WHERE b.agency_id = $1 ORDER BY b.created_at DESC LIMIT 500
```

Returns `{ items: [...] }`.

**Gaps**

- **No paging.** Hard `LIMIT 500`; contract wants `cursor`/`limit` and `hasMore`/`nextCursor`.
- **No `customerReference` filter.** Contract filter not implemented (see §6.4).
- **No `status` filter.** Contract accepts `status` query; code ignores it here (the
  back-office list has filters, the agency list does not).
- Response items are thin rows, not full `Booking` objects (`hotel`, `room`, `stay`, `price`
  are not shaped). Needs mapping.

## 8. `getBooking` — `GET /bookings/{bookingId}`

**Code:** `server/app.ts:1098`, `GET /api/agency/bookings/:id`, plus `bookingDetail`
(`server/app.ts:999`) and `visibleBooking` (identity scrub: removes seller legal name,
supplier ids, hierarchy columns).

Matching:

- 404 `BOOKING_NOT_FOUND` when the id is not in the account scope.
- Identity scrub is strong (`server/app.ts:1075` region) and consistent with the contract's
  "no DMC/supplier field anywhere" rule.

**Gaps**

- Response is the internal `bookingDetail` shape (`id`, `booking_no`, `nights`, `history`,
  `guests`, `priceSnapshot`, `payments`). Contract `Booking` needs a mapped subset. `history`,
  `guests`, `priceSnapshot`, `payments` are internal and must not leak by default.
- Status mapping again (§6.1).

## 9. `cancelBooking` — `POST /bookings/{bookingId}/cancel`

**Code:** `server/app.ts:1107`, `POST /api/agency/bookings/:id/cancel`, state transition via
`transition` (`server/booking-transition.ts`).

Matching:

- Only draft / awaiting_credit_approval / pending can be cancelled; otherwise
  `409 CANCEL_NOT_ALLOWED`.
- 404 `BOOKING_NOT_FOUND` when not in scope.

**Gaps**

- **No penalty.** Contract returns a `CancellationResult` with `cancellation.penalty`
  computed from the quote's cancellation terms. The code just flips status; no penalty math
  in this path.
- **No `202 processing`.** Contract says an unresolved supplier cancel is `202 processing`
  and an already-cancelled booking is idempotent `204`. Code answers `200`
  `{ id, status: "cancelled", previousStatus }` and uses `409` for already-terminal states.
- **No `Idempotency-Key` on cancel.** Contract lists it; the code does not read it.
- Response shape differs (`previousStatus` is internal).

## 10. Authentication — contract vs. code

**Contract:** `ApiKeyAuth`, `Authorization: ApiKey <keyId>:<secret>`; key id safe to log,
secret never logged; sandbox keys separate; IP allow-list per key; `X-Api-Key-Id` echoed.

**Code:** `authenticate` (`server/http.ts` `resolveSession`) reads a **session token** from
the `Authorization` header *or* the `b4b_session` HttpOnly cookie. Role checks via
`roles(...)` / `requireAgency`.

**Gap:** no API-key concept at all — no key table, no key-id, no per-key IP allow-list, no
per-key rate limit, no `X-Api-Key-Id`. This is the single biggest build item, and it likely
belongs in a gateway in front of the app, not inside `server/app.ts`.

## 11. Error envelope

**Contract:** `{ code, message, retryable, requestId, details? }`, `retryable` mandatory,
`requestId` mandatory, HTTP status and `retryable` fixed per code (`x-error-catalogue`).

**Code:** handlers return `{ error: "CODE" }` or `{ error: "VALIDATION_FAILED", fields }`
(e.g. `server/app.ts:780`), or `{ error, fields }` from `httpError`. There is no `message`,
no `retryable`, no `requestId`, and the key is `error`, not `code`.

**Gap:** a response/error adapter is needed. The 25 codes in `x-error-catalogue` also need a
mapping from the internal strings actually thrown (see §12).

## 12. Error-code drift

Internal codes seen in `server/app.ts` that the contract catalogue must reconcile:

- `PRODUCT_NOT_PUBLISHED` (404, cross-agency quote) vs contract `PRODUCT_NOT_FOUND` (404).
  Same intent, different name.
- `QUOTE_OCCUPANCY_MISMATCH`, `QUOTE_NATIONALITY_MISMATCH`, `OCCUPANCY_EXCEEDS_CAPACITY`,
  `PRICE_CHANGED` — present in both, but code returns them as `{ error }`. Good names.
- `NATIONALITY_REQUIRED`, `AGENCY_CONTEXT_REQUIRED`, `PAYMENT_CURRENCY_NOT_SUPPORTED`,
  `FX_RATE_UNAVAILABLE`, `INVALID_LOCATION`, `CONTRACT_NOT_AVAILABLE`,
  `ONLY_DRAFT_CAN_BE_SUBMITTED`, `DRAFT_REQUIRES_NEW_QUOTE` — internal, **not** in the
  contract catalogue. Decide which are buyer-visible and map them.
- `INVALID_QUOTE` (bad/expired token from `verifyQuote`) is mapped to `409`/`400` inline
  (`server/app.ts:780`) — the contract expects `QUOTE_NOT_FOUND` / `QUOTE_EXPIRED`.

## 13. Rate limiting and request id

- **429 / `RATE_LIMITED`:** no rate limiter exists in the code. Contract advertises it.
- **`X-Request-Id`:** the code neither reads nor echoes a request id. Contract requires it in
  every error body and response header.

## 14. Versioning and mounting

- Contract servers are `https://api.bed4book.com/v1` and the sandbox host. The app mounts
  `/api/*` with no `/v1` prefix and no separate sandbox host. A thin gateway is the natural
  place to add `/v1`, API-key auth, rate limit and the error adapter without touching
  `server/app.ts`.

---

## Open questions for the owner

These block a clean v1 implementation. Each is a decision, not a bug.

1. **Gateway vs. in-app.** Should `/v1` (API-key auth, IP allow-list, rate limit, error
   envelope, `/v1` prefix, sandbox host) be a gateway in front of the existing `/api/*`
   app, or built into `server/app.ts`? The code map suggests a gateway, because none of the
   auth/limit/envelope pieces exist today.
2. **Status vocabulary.** What is the external status set — `processing | confirmed |
   cancelled | failed` (contract) — and how do internal `pending / approved / rejected /
   awaiting_credit_approval` map onto it? Is `pending` revealed as `processing`? Is
   `approved` `confirmed`, or is `confirmed` only after supplier confirmation?
3. **Credit-exceeded.** When the booking is over the credit line, is the buyer answer
   `409 CREDIT_APPROVAL_REQUIRED` (contract) or `202 processing` with a later
   `confirmed/failed`? The code currently returns `201` with `awaiting_credit_approval`.
4. **`customerReference` storage.** Do we add a buyer-facing `customer_reference` column on
   `bookings` (and the `GET /bookings?customerReference=` filter), or is the buyer expected
   to use the BED4BOOK `bookingNumber`? Today only `supplier_bookings.customer_ref` exists.
5. **Quote state.** Keep `getQuote`/`cancelQuote` in v1? They need a quote-state table to
   represent `cancelled`/`consumed`. Alternative: drop both operations from v1 and keep the
   stateless signed quote with expiry only.
6. **Cancellation penalty.** Must the buyer cancel return a computed `penalty` (from the
   frozen cancellation terms)? The current cancel path has no penalty math and no `202`
   supplier-cancel state.
7. **Content depth.** Does v1 content need `rooms` and `updatedAt` (incremental pull)? That
   needs a `hotels.updated_at` (or equivalent) plus a rooms join, both small migrations.
8. **Rate + IP policy owner.** Are rate limits and IP allow-lists enforced at the gateway
   (recommended) or per key in the app? Who owns the limit values per plan?

---

## Lint

`docs/api/bed4book-api-v1.openapi.yaml` validates clean with
`openapi-spec-validator` 0.9.0 (`openapi-spec-validator <file>` → `OK`, OpenAPI 3.1.0).
