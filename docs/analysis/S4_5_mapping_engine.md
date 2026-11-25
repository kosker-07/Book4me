# S4.5 Hotel Mapping Engine — Data Model and Slice Plan

Analysis for Issue #320. Analysis only: this document proposes a data model and a
delivery plan. It adds no product code and no migration.

Spec source: `docs/BED4BOOK_Sartname_Ek_S4_Entegrasyon.md` §S4.5, plan slices
`IN2`, `MAP1`, `MAP2` in `docs/BED4BOOK_IS_PLANI.md`, test IDs S4-003 and
S4-011..S4-015.

Code facts were read at base `c194ef8` (`claude/clever-thompson-awnwcc`).

## 1. What exists today

| Concern | Current state | File |
| --- | --- | --- |
| Supplier hotel content | `supplier_hotels` one row per `(supplier_code, supplier_hotel_code)`; `our_code` absent | `server/migrations/086_supplier_content.sql` |
| Supplier code catalogue | `supplier_codes (supplier_code, kind, code, name, our_code text NULL)`; sync never fills `our_code` | same |
| Content sync | `createHotelbedsContentSync`, incremental by `max(last_update)` | `server/suppliers/hotelbeds/content-sync.ts` |
| DMC hotel dedupe | Derived key: `hotel_group_key(name, location)` = normalized `name` + first normalized `location` token; `b4b_norm` strips legal noise words (`the|hotel|otel|oteli`) | `server/migrations/021_hotel_groups.sql` |
| Room dedupe | `b4b_norm(r.name)` computed inline in the search SQL as `room_key` | `server/app.ts` `LOAD_CANDIDATES_SQL` |
| Search winner selection | One cheapest offer per `(hotel_group_key, room_key, board, terms)` | `server/app.ts` search route |
| Sale visibility gate | `effective_agency_sales(agency)` + `hotels.status = 'active'` + active contract/rate plan | `server/app.ts` |
| Supplier offer rows | Appended to `results` with `source: "supplier"`, `supplierHotelCode`, no `hotel_id` | `server/app.ts` `supplierOfferJson` |
| Audit | `audit(client, actorId, agencyId, action, entityType, entityId, targetAgencyId, before, after)` | `server/http.ts:161` |
| Outbound notifications | `enqueueMail` + `processOutbox` (outbox worker) | `server/mail/outbox.ts` |
| Operator settings | `platform_settings` single row (`supplier_test_markup_percent` precedent) | `087`/`088` |

Key gap: search consumes `supplier_hotels` only as an unnamed append (`source: "supplier"`).
Supplier rows are never joined to our `hotels`, so S4-012 ("unmatched hotel is invisible
and unsellable") is currently satisfied by accident — supplier rows have no `hotel_id` and
cannot reach `bookings.hotel_id`. Today a supplier offer is sold only through the test
booking path. A real mapping engine must make matching explicit rather than implicit.

Second gap: `hotel_group_key` is a generated column on `hotels` only. There is no place to
store "this supplier hotel is our hotel X", no score, no reviewer, no audit of the decision.

## 2. Data model

Design rule: keep supplier content supplier-only (086 invariant) and put every mapping
decision in new tables. Never add a nullable column to `supplier_hotels` that a future
contract might wish away; the test environment forbids mapping and the table is a cache.

### 2.1 `hotel_external_codes` — the external code list (spec: "her otel kaydına bağlı dış kod listesi")

```sql
CREATE TABLE hotel_external_codes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id      uuid NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  source        text NOT NULL CHECK (source IN ('giata','jp','dmc','supplier','chain')),
  code          text NOT NULL CHECK (btrim(code) <> ''),
  -- 'giata' and 'jp' are global authorities; 'supplier' codes are namespaced by supplier_code.
  supplier_code text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  -- One code belongs to at most one hotel: a code on two hotels is a conflict, not two rows.
  CONSTRAINT hotel_external_codes_source_code_key UNIQUE (source, code),
  CONSTRAINT hotel_external_codes_supplier_scope
    CHECK ((source = 'supplier') = (supplier_code IS NOT NULL))
);
CREATE INDEX hotel_external_codes_hotel_idx ON hotel_external_codes(hotel_id);
```

Why `UNIQUE (source, code)`: S4-014 says "the same GIATA/JP code bound to two different
hotels" must raise a suspicious-mapping warning. A unique constraint turns that into a
hard error at write time. The suspicion signal then comes from the *attempted* write
(rejected or queued), not from a nightly scan. A conflict must still be surfaced to the
operator, so the insert path records a `hotel_mapping_alerts` row before it fails.

DMC Excel import (`S4` DMC template, optional "GIATA ID / JP code" column) writes here with
`source='dmc'`.

### 2.2 `supplier_hotel_map` — the decided link, with its lifecycle

```sql
CREATE TABLE supplier_hotel_map (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_code         text NOT NULL,
  supplier_hotel_code   text NOT NULL,
  hotel_id              uuid REFERENCES hotels(id) ON DELETE SET NULL,
  state                 text NOT NULL CHECK (state IN
                          ('pending','auto','approved','rejected','frozen')),
  score                 numeric(5,2),          -- 0..100 composite, NULL for code matches
  match_kind            text NOT NULL CHECK (match_kind IN ('code','score','manual')),
  candidate_hotel_id    uuid REFERENCES hotels(id) ON DELETE SET NULL, -- best runner-up, for review
  candidate_score       numeric(5,2),
  decided_by            uuid REFERENCES users(id),
  decided_at            timestamptz,
  frozen_reason         text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supplier_hotel_map_key UNIQUE (supplier_code, supplier_hotel_code),
  -- A sold/approved row must point at a hotel; pending and rejected may not.
  CONSTRAINT supplier_hotel_map_state_target CHECK (
    (state IN ('auto','approved','frozen') AND hotel_id IS NOT NULL) OR
    (state IN ('pending','rejected') AND hotel_id IS NULL))
);
CREATE INDEX supplier_hotel_map_state_idx ON supplier_hotel_map(state, created_at);
CREATE INDEX supplier_hotel_map_hotel_idx ON supplier_hotel_map(hotel_id);
```

`state` carries the whole S4.5 flow:

- `pending` — middle score band, waiting in the operator review queue (S4-011, S4-013).
- `auto` — high score or code match, sells immediately (S4-011).
- `approved` — operator accepted a pending row (S4-011).
- `rejected` — operator said "do not take this hotel"; stops the daily notification (S4-013).
- `frozen` — crisis flow freeze (S4-015): offer pulled from sale, row kept for repair.

`frozen` keeps `hotel_id` so the crisis flow can list affected bookings (they reference our
hotel, and the supplier rows are found through this map).

Room and board mapping reuse the same shape in `supplier_room_map` and
`supplier_board_map`, keyed on `(supplier_code, supplier_room_code, hotel_map_id)` /
`(supplier_code, supplier_board_code)`. Spec: "oda ve pansiyon eşleştirmesi aynı mantıkla".
`hotel_map_id` scopes a room code to one supplier hotel, because supplier room codes are
only meaningful inside a hotel.

### 2.3 `hotel_mapping_alerts` — suspicious-mapping signals (S4-014)

```sql
CREATE TABLE hotel_mapping_alerts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind           text NOT NULL CHECK (kind IN
                   ('code_conflict','geo_conflict','price_outlier','code_changed',
                    'booking_rejected','customer_mismatch')),
  hotel_map_id   uuid REFERENCES supplier_hotel_map(id) ON DELETE CASCADE,
  hotel_id       uuid REFERENCES hotels(id) ON DELETE SET NULL,
  detail         jsonb NOT NULL DEFAULT '{}'::jsonb,
  severity       text NOT NULL DEFAULT 'warn' CHECK (severity IN ('info','warn','urgent')),
  resolved_at    timestamptz,
  resolved_by    uuid REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hotel_mapping_alerts_open_idx ON hotel_mapping_alerts(created_at DESC)
  WHERE resolved_at IS NULL;
```

Five S4-014 signals map to `kind`:

| Spec signal | kind | Producer |
| --- | --- | --- |
| coordinate/address contradiction | `geo_conflict` | scoring pass compares stored lat/long/address |
| one GIATA/JP code on two hotels | `code_conflict` | the failed insert into `hotel_external_codes` |
| offer price far from the same hotel's other offers | `price_outlier` | search winner pass |
| supplier changes its code | `code_changed` | content sync sees a new `supplier_hotel_code` |
| hotel rejects a booking as "no record" | `booking_rejected` | supplier booking response handling |

`customer_mismatch` is MAP3 (S4-016), listed here so the table has one home.

### 2.4 Scoring

Score is a weighted sum, 0..100, computed only from facts already stored (no external
call): distance in metres from longitude/latitude, `b4b_norm` name similarity
(trigram or token Jaccard), city/postcode match, star/category closeness, phone, website,
chain code. Bands, configurable in `platform_settings`:

- `>= auto_threshold` (default 85) → `auto`
- `pending_threshold .. auto_threshold` (default 55..85) → `pending`
- `< pending_threshold` → no row, the supplier hotel counts as new; creating a new `hotels`
  row stays an operator action (see open question Q1)

The scoring function lives in `server/suppliers/mapping/score.ts` and is pure, so it is
unit-testable without a database.

### 2.5 Sale gate

One predicate, used by search, price check and booking:

```sql
-- sells(hotel_map) is true only for 'auto' and 'approved'
```

The cleanest wiring reuses the existing `source` column of search results:

- `source: "supplier"` today → keep for test-only rows.
- Mapped supplier rows get `source: "mapped_supplier"` and a real `hotel_id`, so they join
  the normal winner selection by `hotel_group_key`/`room_key`.
- `pending`, `rejected`, `frozen` rows never enter the result set (S4-012).

This keeps S1.10 (supplier name hidden) because `supplierOfferJson` already strips identity.

### 2.6 Notifications (S4-013)

Daily job (reuse the mail outbox, not a new transport):

1. `SELECT` every `pending` row with `age = now() - created_at`.
2. Group per operator agency; send one summary mail plus a panel counter.
3. Severity: `urgent` when age ≥ 7 days, `warn` at ≥ 3 days, else `info`.
4. Stop for a row when it leaves `pending` (approved/auto/rejected).

Every notification and every state change writes `audit(...)` with action
`mapping.pending_notified`, `mapping.approved`, `mapping.rejected`, `mapping.frozen`,
`mapping.repaired` (S4-015 step "her adım audit'e yazılır").

### 2.7 Crisis flow (S4-015)

Freeze is a state change, not a delete: `frozen` keeps `hotel_id`, pulls the offer from
sale, and lets the flow list affected bookings:

```sql
SELECT b.booking_no, b.agency_id, b.check_in, b.check_out, sb.supplier_ref, sb.state
  FROM supplier_hotel_map m
  JOIN bookings b ON b.hotel_id = m.hotel_id
  LEFT JOIN supplier_bookings sb ON sb.booking_id = b.id AND sb.supplier_code = m.supplier_code
 WHERE m.id = $1 AND b.check_in >= $2
 ORDER BY b.check_in;   -- check_in within 7 days sorts first
```

Steps 1..6 of the spec each map to one audited action. Voucher correction reuses the
existing booking-status history, no new table.

## 3. Slice plan

Three PR-sized slices. Each is independently shippable and leaves the system consistent.
Base `c194ef8` has migrations up to `111_status_history_system_actor.sql`, so new files
start at `112_`.

### Slice A — MAP1a: code table, map table, scoring, review queue (S4-011, S4-003)

- Migration: `hotel_external_codes`, `supplier_hotel_map`, `supplier_room_map`,
  `supplier_board_map`, `platform_settings.mapping_threshold_auto`,
  `mapping_threshold_pending`.
- `server/suppliers/mapping/score.ts` (pure), `match.ts` (code-first, then score).
- Operator routes: `GET /api/operator/mapping/queue` (pending, sorted by age),
  `POST /api/operator/mapping/:id/approve|reject`.
- Red specs first: code match auto-links; mid score lands in `pending`; low score creates
  no link.

### Slice B — MAP1b: sale gate, search wiring, daily notifications (S4-012, S4-013)

- Search: join mapped supplier hotels into winner selection; `sells()` gate.
- Booking: reject a supplier offer whose map state is not `auto`/`approved`.
- Daily notify job in the existing outbox worker + panel counter.
- Specs: unmatched hotel invisible; pending hotel unsellable; notification stops on
  approve/reject; 3/7-day severity.

### Slice C — MAP2: suspicious detection + crisis flow (S4-014, S4-015)

- `hotel_mapping_alerts` and the five producers.
- Freeze/release routes, affected-booking list, voucher repair, every step audited.
- Specs: duplicate code is rejected and alerted; price outlier raises a warn; freeze pulls
  the offer and lists bookings; each repair writes an audit row.

### Dependencies

```
A (tables + score + queue)
  └─ B (sale gate + notify)      ← needs A's states
       └─ C (alerts + crisis)    ← needs B's search wiring for "pull from sale"
```

MAP3 (`customer_mismatch`) stays out of scope here; it is a separate issue and only shares
the `hotel_mapping_alerts` table.

## 4. Interaction with existing rules

- **11 November rule (same hotel from several DMCs groups automatically).** `b4b_norm` /
  `hotel_group_key` already does this for our own `hotels`. The mapping engine must use the
  *same* normalization for score-name similarity, or the two dedupe paths disagree. Reuse
  `b4b_norm` rather than a second normalizer.
- **Test-environment restriction.** Migration 086 states the test environment forbids
  mapping. So Slice A ships tables and code with no live supplier map filled. Real rows
  arrive only when a contract exists. This keeps S4-011 tests able to use a mock supplier.
- **S1.10 supplier identity hidden.** Mapped rows must pass through `supplierOfferJson` and
  never expose `supplier_code` to a sub-agency; the review queue is operator-only.
- **Grouping keys.** Adding `hotel_id` to mapped supplier offers means the winner selection
  compares supplier and own offers in the same group. That is intended (spec: they compete),
  but it changes the search result count for any hotel that gets mapped. Call this out in
  the Slice B PR.

## 5. Open questions

These block or shape implementation and need an owner decision. They are also posted as a
comment on #320.

1. **Q1 — does a low score auto-create a `hotels` row?** The spec says "low score counts as
   a new hotel". That can mean (a) create a shadow `hotels` row in `draft` for review, or
   (b) create nothing and list it in a "new supplier hotels" view. (a) is faster to sell,
   (b) keeps `hotels` clean and avoids junk rows from a whole supplier catalogue sync.
   Recommendation: (b), because a full Hotelbeds sync would otherwise create tens of
   thousands of `draft` rows under one owner agency. Needs confirmation.
2. **Q2 — which owner agency owns a shadow/new hotel created from a supplier?** `hotels`
   requires `owner_agency_id`. The platform operator agency is the only sensible owner, but
   that agency id must be defined or configured.
3. **Q3 — licence decision (GIATA vs Juniper).** Spec: "which code licence is bought is the
   owner's commercial decision". Scoring can run without either licence from stored
   `supplier_hotels` fields, but `source='giata'|'jp'` codes only arrive with a licence.
   Slice A can ship with `supplier` codes only; is that acceptable for the first release?
4. **Q4 — thresholds.** Defaults 85 / 55 are proposals. Confirm the bands, or leave them in
   `platform_settings` and let the operator tune after go-live.
5. **Q5 — room/board mapping source.** Supplier room/board names come from `supplier_codes`
   after content sync. Board naming differs per supplier ("BB", "Bed & Breakfast",
   "Breakfast"). Do we need a board dictionary table, or is `b4b_norm` equality enough for
   v1? Recommendation: `b4b_norm` equality for v1, dictionary later.
6. **Q6 — price-outlier definition.** "Offer far from the same hotel's other offers" needs a
   number (e.g. > 40% below the median of the same `(hotel, room, board, stay)` group).
   Confirm a threshold or make it configurable.
7. **Q7 — does the mapping engine own `hotels.status` for mapped supplier hotels?** A mapped
   supplier hotel may be `inactive` in our catalogue but sellable through the supplier. The
   sale gate reads `hotels.status = 'active'`; decide whether mapping is allowed to force
   `active` or whether the gate reads map state only.

## 6. Effort estimate

| Slice | Migration | Server | Operator UI | Specs | Rough days |
| --- | --- | --- | --- | --- | --- |
| A | 1 | score + match + queue routes | queue screen | ~10 | 3-4 |
| B | 0 | search + booking gate + notify job | counter | ~8 | 2-3 |
| C | 1 (alerts) | detection + crisis routes | alert + crisis screens | ~10 | 3-4 |

Total ~8-11 engineering days, matching three PRs.
