# FL1 — Flight package: analysis and test spec (S1-150 … S1-159, cross-refs S1-160 … S1-163, S1-093)

Analysis only. No product code. This document does not reserve migration numbers or M-IDs (Claude does that).

- Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § S1.17 "Flight paketi — uçuş sözleşmesi, net fare, satış ve analiz" (lines ~174–194, test IDs S1-150 … S1-159).
- Cross-refs read: S1.4 (credit chain), S1.9 (operations / Flight / FX, S1-093, S1-096…098), S1.10 (commercial rates, 0% defaults), S1.16 (packages, S1-160…163), S1.21 (CRM, not referenced by S1.17), `docs/BED4BOOK_IS_PLANI.md` Phase 8 (FL1…FL7).
- Conflict rule: S1.17 wins over the search-engine spec.
- Branch: `analysis/fl1-flight`. Base: `origin/claude/clever-thompson-awnwcc` @ `5d886eb`.
- Owner decisions locked 18 Nov 2026. "Not in spec = not built." This file lists open business questions; it does not decide them.

## Step 1 — source inventory and BUILT / NOT BUILT map

### How the source was read

Read in this order: `docs/CODEMAP.md` (symbol index), then only the files the task names. Symbols were found by name (no repo-wide scan).
Method note: "BUILT" means product code in `server/` or `web/`. The offline demo under `src/` is **not** product code; rows that exist only there are marked `DEMO ONLY`. `PARTIAL` means a generic mechanism exists that a flight slice can reuse, but no flight-specific behaviour exists.

Key finding: **there is no product Flight code in `server/` or `web/`.** The only Flight behaviour today is the offline demo:

| Where | Symbol | What exists |
| --- | --- | --- |
| `src/updates/u011-flight-ui.js` | `SC.FL`, `SC.FL.FARES`, `SC.FL.row`, `A.sc2flGo`, `SC.FL.render` | Demo flight search → result list → fare detail. Static fare families and a demo markup (`SC.FL.mk = 8`). Screen says "demo". |
| `src/updates/u010b-showcase-v2-ui.js` | `SC.FLIGHTS`, `SC.pkg`, `SC.pkQ`, `A.sc2pkGo` | Two hard-coded demo flights; S1.16 package tab with passenger-room match. |
| `src/updates/u010b-showcase-v2-ui.js` | `SC.XS.xfc`, `.xpnr`, `.xfa`, `.xfca` | Placeholder ("yakında") descriptors for S1.17 contract, PNR, own analytics and competitor analytics. No data, no actions. |
| `src/domain/search.js` | `SR.apiFlights`, `SR.flItem` | Deterministic simulated supplier flight search for the demo. Not a real API. |
| `tests/demo-data.js` | `FLIGHTS` (from `src/data/demo/flights.csv`) | 20 demo flights (10 charter + 10 scheduled) validated by the demo-data test. |
| `src/data/demo/flights.csv` | columns `flight_id,type,airline,route,days,aircraft,baggage_kg,net_fare_eur,cancellation_type` | Demo dataset only. |

Generic mechanisms already built that FL1 reuses:

| Spec | Location | Symbol | Reuse |
| --- | --- | --- | --- |
| S1-150 form + validation | `server/contract-routes.ts` | `contractRouter.post("/api/admin/hotels/:id/contracts")` | Contract form pattern (validation → 400, transactional write). Hotel-specific. |
| S1-151 Excel import | `server/contract-import-routes.ts` | `contractImportRouter.post("/api/contracts/import/preview")`, `.../import/:id/confirm`, `GET .../imports` | Preview → confirm flow; invalid rows never published. Hotel-shaped. |
| S1-151 row planning | `server/contract-import/plan.ts` | `planHotel`, `PlanIssue`, `RoomPlan`, `HotelPlan`, `rowCount` | Per-row error/warning list. Hotel-shaped. |
| S1-151 readers | `server/contract-import/excel-reader.ts`, `grid-reader.ts`, `pdf-reader.ts`; `src/readers/xlsx.js`, `xlparse.js` | readers | Excel parse. Reusable for a flight template. |
| S1-152 currency consistency | `server/migrations/006_contracts_nationality.sql` | `contract_rate_plans_check()` trigger | Currency-lock trigger pattern for charter block vs scheduled fare. |
| S1-153 effective permission (Flight default off) | `server/permissions.ts` | `MODULES` (`"flight"`), `TOGGLE_GATED = ["flight","hr","benchmark"]`, `effectivePermission`, `effectiveModules`, `canAccess`, `PERMISSION_SQL`, `fromRow` | Effective permission = contract ∩ package matrix ∩ role ∩ operator toggle. Flight already defaults off. |
| S1-153 package matrix | `server/admin-routes.ts` | `GET /api/admin/packages`, `PUT /api/admin/packages/:id/modules`; migration `073_permission_engine.sql` (`packages`, `package_modules`); `tests/server/f2-package-matrix.integration.test.ts` | Operator per-package module toggle. |
| S1-153 contract service scope | `server/onboarding-routes.ts` | `SERVICES = ["Hotel","Transfer","Flight","Tour"]`, `dmc_contracts.services` | "Flight" already accepted as a contract service. |
| S1-153 demo gate | `src/updates/u010b-showcase-v2-ui.js`, `src/updates/u011-flight-ui.js` | `SC.GATE`, `VM.can` wrapper, `SC.GATE.xfl = "flight"` | Demo hides Flight screens when the demo toggle is off. |
| S1-154 market price chain | `server/pricing.ts` | `priceMarketplaceChain`, `MarketplacePriceChain`; migration `011_marketplace_price_chain.sql` | Multi-currency marketplace price chain (hotel). No flight mandatory-price rule. |
| S1-155 markup chain (default 0) | `server/pricing.ts` | `Markup`, `nightlySellMinor`, `nightlySellCents`, `platformFeeMinor`; migration `011_marketplace_price_chain.sql` (`marketplace_markup_percent DEFAULT 0`, `platform_fee_percent DEFAULT 0`) | Markup arithmetic and 0% defaults (hotel). |
| S1-155/156 demo fares | `src/updates/u011-flight-ui.js` | `SC.FL.FARES`, `SC.FL.row`, `SC.FL.mk` | Static fare families with cancellation labels; markup hard-coded at 8%, i.e. **not** the spec default 0%. |
| S1-096…098 FX | `server/fx.ts` | `FxRate`, `loadCachedFreshRates`, `loadFreshRates`, `comparisonRates`, `EUR_RATE`; `contract-routes.ts` `GET/POST /api/admin/fx-rates` | Multi-currency net fare conversion; cached rates. |
| S1-030…035 credit / ledger | `server/app.ts`, migration `050_finance_ledger.sql` | credit approval routes, ledger triggers | Booking approval and ledger posting used by any sold flight. |
| S1-159 encrypted vault pattern | `server/mail-routes.ts`; `server/mail/crypto.ts` | `encryptSecret`, `decryptSecret` | Credential-at-rest encryption pattern (mail settings). No competitor-screen logic. |
| S1-159 audit pattern | `server/app.ts` | `audit_logs` writes | Every sensitive action is audited. No competitor-analysis audit. |

### Test-ID list from the spec

**S1.17 core (Flight package):**

1. **S1-150** Flight contract form entry; missing required field → 400 and nothing is written.
2. **S1-151** Excel upload; valid rows load, invalid rows are listed and do not go live.
3. **S1-152** Charter block vs scheduled net fare kept separate; block overrun is rejected.
4. **S1-153** Flight-off DMC cannot reach menu / action / API; another DMC's flight returns 404 as if it does not exist.
5. **S1-154** DMC upload requires a marketplace price; a block without a price is not saved.
6. **S1-155** Net fare + operator/DMC markup chain (default 0%).
7. **S1-156** Release and cancellation type apply the loader's conditions; release is editable afterwards.
8. **S1-157** Flight time change updates the transfer time and sends notifications (driver, guide, agency, hotel).
9. **S1-158** Load factor and sales-pace report is consistent with sales.
10. **S1-159** F6 key off → DMC cannot see the screen; credentials encrypted; every use audited.

**S1.16 package cross-refs (the source of the "S1-150..+"; S1.17 F3 says the package link lives in S1.16):**

11. **S1-160** Package tab and search fields (Oteller | Paketler | Transfer | Turlar | Uçuşlar; flight strip; one-line search card).
12. **S1-161** Selecting a flight pre-fills hotel dates and shows one package price.
13. **S1-162** No automatic change on flight change/cancel; package cancellation uses the loader's condition (default full no-show).
14. **S1-163** Passenger-room exact match: 5 pax / 4 guests → "1 passenger not placed" and booking disabled; 5 / 5 → booking open; 5 / 6 → rejected with an explanatory error.

**S1.9 cross-ref:**

15. **S1-093** Net-fare Flight: separate department, net-fare ticket entry, sales and ticket management; operator opens per DMC with one click, default off.

### BUILT / NOT BUILT table (draft)

Legend: **BUILT** = product code satisfies it · **PARTIAL** = generic mechanism only · **DEMO ONLY** = `src/` demo, not product · **NOT BUILT** = no code.

| Test ID | Requirement | Status | Product code (file:symbol) | Demo-only (`src/`) | Notes |
| --- | --- | --- | --- | --- | --- |
| S1-150 | Contract form; missing required → 400, no write | NOT BUILT | Pattern: `server/contract-routes.ts:contractRouter.post("/api/admin/hotels/:id/contracts")` | `u010b:SC.XS.xfc` (placeholder) | No flight contract table or route. |
| S1-151 | Excel upload; valid load, invalid listed, not published | NOT BUILT | Pattern: `server/contract-import-routes.ts:contractImportRouter`; `server/contract-import/plan.ts:planHotel` | `src/readers/xlsx.js`, `xlparse.js` | Import is hotel-shaped; no flight template or row planner. |
| S1-152 | Charter block vs scheduled net fare; block overrun rejected | NOT BUILT | Pattern: `006_contracts_nationality.sql:contract_rate_plans_check()` | `src/data/demo/flights.csv` (`type`, but no allotment rule) | Demo data distinguishes `charter`/`scheduled`; no block counter, no overrun rejection. |
| S1-153 | Flight-off DMC: no menu/action/API; other DMC's flight = 404 | PARTIAL | `server/permissions.ts:MODULES`, `TOGGLE_GATED`, `effectivePermission`, `effectiveModules`, `PERMISSION_SQL`; `server/admin-routes.ts:GET /api/admin/packages` | `u010b:SC.GATE`, `VM.can`; `u011:SC.GATE.xfl` | Gate logic exists and Flight defaults off. No flight API to gate; 404-by-absence today. |
| S1-154 | DMC upload requires marketplace price; no price → not saved | NOT BUILT | Pattern: `server/pricing.ts:priceMarketplaceChain`, `MarketplacePriceChain` | — | No flight upload path, so no mandatory-price rule. |
| S1-155 | Net fare + operator/DMC markup chain, default 0% | PARTIAL | `server/pricing.ts:nightlySellMinor`, `nightlySellCents`, `platformFeeMinor`; `011_marketplace_price_chain.sql` (DEFAULT 0) | `u011:SC.FL.FARES`, `SC.FL.row`, `SC.FL.mk` | Hotel markup chain exists. Demo flight markup is hard-coded 8%, not the spec default 0%. |
| S1-156 | Release + cancellation type from loader; release editable | NOT BUILT | — | `u011:SC.FL.FARES[].cx` (static labels) | No loader-set values, no edit path. |
| S1-157 | Flight time change → transfer time + notifications | NOT BUILT | — | `u010b:SC.XS.xtr` (placeholder) | No external flight API, no tracking job. |
| S1-158 | Load factor + sales-pace report consistent with sales | NOT BUILT | — | `u010b:SC.XS.xfa` (placeholder) | No flight sales, no analytics. |
| S1-159 | F6 off → screen hidden; credentials encrypted; each use audited | NOT BUILT | Pattern only: `server/mail/crypto.ts:encryptSecret`, `decryptSecret`; `audit_logs` | `u010b:SC.XS.xfca` (placeholder) | No competitor screen, vault, or audit event. |
| S1-093 | Net-fare Flight department; operator per-DMC toggle, default off | PARTIAL | `server/permissions.ts:TOGGLE_GATED` (flight off by default) | `u011:SC.FL.render` (search/fare detail only) | Toggle exists; no Flight department, ticket, or PNR management. |
| S1-160 | Package tab + search fields + flight strip | DEMO ONLY | Generic only: `server/admin-routes.ts` package matrix is admin, not customer package search | `u010b:SC.pkg`, `SC.pkQ`, `A.sc2pkTab` | Product has no package search. |
| S1-161 | Flight selection pre-fills hotel dates; one package price | DEMO ONLY | — | `u010b:SC.pkg` (strip + pre-filled dates), `SC.pkResults` (hotel + flight + transfer total) | Demo-only calculation. |
| S1-162 | No auto change on flight change/cancel; loader's cancel condition | NOT BUILT | — | `u011` note text only | Text says the system makes no automatic change. No behaviour. |
| S1-163 | Passenger-room exact match (5/4, 5/5, 5/6 cases) | DEMO ONLY | — | `u010b:SC.placed`, `A.sc2pkGo`, `SC.pkg` (miss message, disabled button) | Demo enforces the match. Not in product. |

Summary: **0 product BUILT** rows, **3 PARTIAL** (S1-153, S1-155, S1-093), **3 DEMO ONLY** (S1-160, S1-161, S1-163), **9 NOT BUILT** (S1-150, S1-151, S1-152, S1-154, S1-156, S1-157, S1-158, S1-159, S1-162).

### Early questions (full list in Step 3)

These are recorded now so they are not lost; none is decided here.

- **Q1** S1.17 F2 says the upload agent runs "only for exceptions". Does a flight Excel row with an unknown column set go to an exception queue that blocks the whole file, or publish valid rows and hold only the bad ones? S1-151 says valid rows load and invalid rows are listed; confirm the file is partially publishable.
- **Q2** S1-152 "block overrun is rejected" — overrun of what: seats sold vs contracted allotment, or seats per departure date? Is the block per flight or per date?
- **Q3** S1-154 DMC upload "must give a price for the BED4BOOK marketplace". Is that price the DMC's sell price (net + DMC markup) or a separate marketplace-only field?
- **Q4** S1-155 default markup 0% — the demo currently shows 8%. Confirm product default is 0% and the demo must be aligned (or explicitly labelled as a demo value).
- **Q5** S1-156 cancellation types are "full no-show (non-refundable), cancellable, partially cancellable". For "partially cancellable", what fields define the partial amount (percent, nights, flat fee)? Not in spec.
- **Q6** S1-157 needs an external flight-data API. Which provider, and is this blocked until the Phase 8 FL6 decision? The spec says it is a later phase.
- **Q7** S1-158 "profit per seat" — is cost the net fare only, or net fare + allocated platform/AI cost (S1.19 says DMC never sees cost; this is operator-only)? 
- **Q8** S1-159 competitor screens use user-provided credentials. Which vault/key management, and what retention for audit entries? Legal side is owner's.
- **Q9** S1-160/161 package price: the flight is sold as one package price. Does the package price include transfer, and does the agency ever see the flight net fare (S1.8 says no net cost disclosure)?
- **Q10** S1-163 rejects over-placement with an error but S1-161 says booking is disabled before submit. Confirm over-placement is blocked client-side and server-side.

## Step 2 — proposed data model, routes and slice plan (FL1a … FL1k)

Design rule: **a flight contract is a priced product with dated departures**, not a nightly
inventory grid. The hotel pipeline is reused as a *process* (form → validate → scope gate → one
transaction → audit; Excel → preview → confirm), never as a schema. Every table below is a sketch.
**Migration numbers: TBD by Claude.** No M-ID or migration number is reserved here.

### 2.1 What the current schema can and cannot hold

Checked by name in `server/migrations/` and `server/`:

| Question | Answer | Evidence |
| --- | --- | --- |
| Is there a flight table? | No. | Table list across `server/migrations/*.sql`; no `flight*` table. |
| Can `bookings` hold a flight sale? | **No.** `hotel_id`, `rate_plan_id`, `check_in`, `check_out` are `NOT NULL`. | `001_initial.sql` `bookings`; the whole graph hangs off it: `booking_guests` (006), `booking_nights` (001), `booking_price_snapshots` (006, PK `booking_id`), `vouchers` (003). |
| Can `booking_price_snapshots` be reused? | **No.** PK is `booking_id → bookings`, and it carries hotel columns (`contract_id → hotel_contracts`, `rate_plan_id`, `nationalities`). | `006_contracts_nationality.sql:164` |
| Is there a travel-package table? | **No.** `packages` is the *permission* package matrix (`package_modules`), unrelated to S1.16. | `073_permission_engine.sql:19` |
| Is there a transfer booking to link S1-157 to? | **No.** Transfer loading (TR1) is still analysis; only demo transfers exist. | `docs/analysis/TR1_transfer_loading.md` |
| Where do contract services live? | `dmc_contracts.services` (`'Flight'` already allowed) and `agencies.contract_services`. | `079_dmc_contract.sql:12`; `073_permission_engine.sql:7` |
| Where is the Flight toggle? | `TOGGLE_GATED` in `server/permissions.ts`, default off. | `server/permissions.ts:43` |
| Where do supplier/API credentials live today? | `supplier_connections` has `kind` including `'flight'` but **no credential column**; the only vault is mail settings. | `060_supplier_connections.sql`; `server/mail/crypto.ts:encryptSecret` |

Consequence: a flight sale needs **its own booking tables**, or a widening of `bookings` that would
touch every hotel route and four FKs. Recommendation below is new tables; see QUESTION 11.

### 2.2 `flight_contracts` — one uploaded flight contract per DMC

```sql
-- migration: TBD by Claude
CREATE TABLE IF NOT EXISTS flight_contracts (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id     uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  dmc_contract_id     uuid REFERENCES dmc_contracts(id) ON DELETE RESTRICT, -- S1.5 scope evidence
  loaded_by_agency_id uuid NOT NULL REFERENCES agencies(id),                -- operator or DMC: sets conditions
  code                text NOT NULL CHECK (code ~ '^[A-Z0-9_-]{1,40}$'),
  name                text NOT NULL CHECK (btrim(name) <> ''),
  currency            char(3) NOT NULL REFERENCES currencies(code),
  valid_from          date,
  valid_to            date,
  cancellation_type   text NOT NULL CHECK (cancellation_type IN
                        ('no_show','cancellable','partially_cancellable')),
  cancellation_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  status              text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','inactive')),
  import_meta         jsonb,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_agency_id, code),
  CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_to >= valid_from)
);
CREATE INDEX IF NOT EXISTS flight_contracts_owner_idx
  ON flight_contracts(owner_agency_id, status, created_at DESC);
```

Column notes, mirroring `transfer_contracts` from TR1 so the two loaders stay symmetrical:

- `owner_agency_id` — the tenant that owns the data; every read/write is scoped by it. Reuses the
  `ownedHotel()` shape (`server/admin-routes.ts`) as a new `ownedFlight()` so a foreign contract
  returns **404, not 403** (S1-153 second half).
- `loaded_by_agency_id` — the spec's base principle "koşulları her zaman fiyatı yükleyen belirler".
  Equal to `owner_agency_id` when the DMC loads; equal to the operator agency when the operator
  loads. It decides who may edit `release` (S1-156) and whether a marketplace price is mandatory
  (S1-154).
- `currency char(3) REFERENCES currencies(code)` — same shape as `hotel_contracts.currency`;
  `currencies.minor_units` drives `parseMinor()` / `formatMinor()` in `server/pricing.ts`.
- `cancellation_type` + `cancellation_policy jsonb` — contract level, one loader decision per
  upload. `partially_cancellable` detail stays free-form jsonb (QUESTION 5 from Step 1).
- `dmc_contract_id` — nullable evidence row; see TR1 QUESTION 11 (same open point). Whether it
  must be `NOT NULL` here is Q19.
- `status` — `draft` until a valid row is confirmed, so a broken import can never go live (S1-151).

### 2.3 `flight_fares` — the sellable flight product (the "rate plan" analogue)

```sql
-- migration: TBD by Claude
CREATE TABLE IF NOT EXISTS flight_fares (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flight_contract_id uuid NOT NULL REFERENCES flight_contracts(id) ON DELETE RESTRICT,
  kind              text NOT NULL CHECK (kind IN ('charter','scheduled')),  -- S1-152 separation
  flight_no         text NOT NULL CHECK (btrim(flight_no) <> ''),
  airline_name      text NOT NULL DEFAULT '',
  origin_iata       char(3) NOT NULL,
  destination_iata  char(3) NOT NULL,
  aircraft_type     text,
  capacity          integer CHECK (capacity BETWEEN 1 AND 900),             -- physical seats
  baggage_kg        smallint CHECK (baggage_kg BETWEEN 0 AND 100),
  cabin_class       text NOT NULL CHECK (cabin_class <> ''),
  net_fare_minor    bigint NOT NULL CHECK (net_fare_minor >= 0),
  release_days      smallint CHECK (release_days BETWEEN 0 AND 365),         -- default for departures
  status            text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','inactive')),
  import_meta       jsonb,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (origin_iata <> destination_iata),
  UNIQUE (flight_contract_id, flight_no, origin_iata, destination_iata, cabin_class)
);
CREATE INDEX IF NOT EXISTS flight_fares_route_idx
  ON flight_fares(origin_iata, destination_iata, kind) WHERE status = 'active';
```

Column notes:

- `kind` is the S1-152 separation. Charter and scheduled rows share one table because their
  contract fields are identical; the *block* lives only on departures and is allowed only for
  `kind = 'charter'` (checked by trigger, see 2.4). Alternative: two tables — QUESTION 12.
- `net_fare_minor bigint` + contract `currency` — consistent with `parseMinor()` and with
  `transfer_products.price_minor` in TR1. Never a float.
- `capacity` (aircraft seats) is distinct from block allotment on a departure. The spec lists both
  ("uçak tipi ve kapasite" vs "charter blok (allotment)"). Rule: `allotment <= capacity`, enforced in
  code and by trigger.
- `release_days` here is the contract default; a departure may override it (S1-156 "release
  sonradan yeniden düzenlenebilir").
- `cabin_class` as text ("Ekonomi", "Business"). The demo's Basic/Flex/Flex Plus are fare
  families, not cabin classes — QUESTION 21. No class reference table in v1.
- One row per (flight no, route, class). A cabin-class variant is a separate fare row, so the net
  fare never mixes classes.

### 2.4 `flight_departures` — dated departures, charter block and overrun guard

```sql
-- migration: TBD by Claude
CREATE TABLE IF NOT EXISTS flight_departures (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flight_fare_id        uuid NOT NULL REFERENCES flight_fares(id) ON DELETE RESTRICT,
  departs_at            timestamptz NOT NULL,
  arrives_at            timestamptz,
  seats_allotment       integer CHECK (seats_allotment >= 0),   -- NULL = no block (scheduled)
  seats_reserved        integer NOT NULL DEFAULT 0 CHECK (seats_reserved >= 0),
  marketplace_price_minor bigint CHECK (marketplace_price_minor >= 0), -- S1-154
  marketplace_currency  char(3) REFERENCES currencies(code),
  release_days          smallint CHECK (release_days BETWEEN 0 AND 365), -- override
  status                text NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  import_meta           jsonb,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (flight_fare_id, departs_at),
  CHECK (seats_allotment IS NULL OR seats_reserved <= seats_allotment),
  CHECK (arrives_at IS NULL OR arrives_at > departs_at),
  CHECK (status <> 'cancelled' OR seats_reserved >= 0)
);
CREATE INDEX IF NOT EXISTS flight_departures_soon_idx
  ON flight_departures(departs_at) WHERE status = 'active';
```

Column notes:

- `seats_allotment NULL` = scheduled fare with no block. **S1-152 guard:** a trigger (pattern:
  `006_contracts_nationality.sql:contract_rate_plans_check()`) rejects a non-NULL allotment when the
  parent fare is `scheduled`, and rejects a charter departure without an allotment.
- `seats_reserved <= seats_allotment` is a CHECK, but the *rejection* path must be an atomic
  `UPDATE flight_departures SET seats_reserved = seats_reserved + $n
   WHERE id = $1 AND seats_reserved + $n <= seats_allotment` returning 0 rows → 409
  `BLOCK_OVERRUN`. A CHECK alone would surface as a 500 after a race. Same shape as
  `inventory_daily.reserved <= allotment` (`001_initial.sql:65`) and its booking decrement.
- `marketplace_price_minor` / `marketplace_currency` — S1-154. Nullable in SQL because the operator
  may load without one; a trigger (or the route) makes it `NOT NULL` for rows whose
  `flight_contracts.loaded_by_agency_id <> owner_agency_id` (DMC upload). See QUESTION 13.
- `departs_at timestamptz` — one instant for sorting and for the S1-157 comparison. Local time is
  presentation; the route stores/returns UTC. See QUESTION 14 (who supplies the timezone).
- `status = 'cancelled'` exists because S1-162 says a flight cancellation must *not* auto-change
  anything: the row is marked, the package/transfer stays as sold, and the seller intervenes.

### 2.5 Selling a flight: `flight_bookings` + passengers + snapshot

`bookings` cannot be reused (2.1). Proposed, hotel-shaped but separate:

```sql
-- migration: TBD by Claude
CREATE TABLE IF NOT EXISTS flight_bookings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_no          text NOT NULL UNIQUE,
  agency_id           uuid NOT NULL REFERENCES agencies(id),
  flight_departure_id uuid NOT NULL REFERENCES flight_departures(id),
  pnr                 text CHECK (pnr IS NULL OR pnr ~ '^[A-Z0-9]{5,8}$'),
  ticket_no           text,
  pax_count           integer NOT NULL CHECK (pax_count > 0),
  net_minor           bigint NOT NULL CHECK (net_minor >= 0),
  markup_minor        bigint NOT NULL DEFAULT 0 CHECK (markup_minor >= 0),
  total_minor         bigint NOT NULL CHECK (total_minor >= 0),
  currency            char(3) NOT NULL REFERENCES currencies(code),
  status              text NOT NULL CHECK (status IN ('pending','approved','rejected','cancelled')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS flight_booking_passengers (
  flight_booking_id uuid NOT NULL REFERENCES flight_bookings(id) ON DELETE CASCADE,
  passenger_index   smallint NOT NULL CHECK (passenger_index >= 0),
  first_name        text NOT NULL,
  last_name         text NOT NULL,
  passport_no       text,
  nationality       char(2) REFERENCES countries(code),
  seat_no           text,
  PRIMARY KEY (flight_booking_id, passenger_index)
);
```

- `net_minor` / `markup_minor` / `total_minor` are frozen at booking time. A separate
  `flight_price_snapshots` table is not needed in v1 because these three columns *are* the snapshot
  for a flight (no nationality matrix, no nightly grid). If S1.16 packages need a combined
  hotel+flight snapshot, that belongs to the package slice (FL1k). See QUESTION 15.
- `pnr` and `ticket_no` cover S1-093 / F3 ("bilet, PNR ve yolcu listesi"). PNR is unique per
  departure in airline practice; a partial unique index is proposed:
  `UNIQUE (flight_departure_id, pnr) WHERE pnr IS NOT NULL`. See QUESTION 16.
- Allotment decrement, insert and ledger/audit happen in one `withTransaction`, the same way the
  hotel approval path does it.

### 2.6 Excel import: reuse `contract_imports` with `kind = 'flight'`

Identical finding and fix as TR1 § 2.3. `contract_imports` (020) is hotel-agnostic in its columns
(`owner_agency_id`, `uploaded_by`, `file_sha256`, `status`, `preview jsonb`, `result jsonb`).

```sql
-- migration: TBD by Claude
ALTER TABLE contract_imports ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'hotel'
  CHECK (kind IN ('hotel','transfer','flight'));
DROP INDEX IF EXISTS contract_imports_confirmed_once;
CREATE UNIQUE INDEX contract_imports_confirmed_once
  ON contract_imports(owner_agency_id, kind, file_sha256) WHERE status = 'confirmed';
```

Why the index changes: today `(owner_agency_id, file_sha256) WHERE status='confirmed'` makes a
workbook single-use per DMC, so a DMC that already confirmed a hotel file could never confirm a
flight file with the same name/bytes. The `409 DUPLICATE_IMPORT` guard stays, once per kind.

Reader/planner split, sibling modules (no `if` inside `planHotel`):

- `server/contract-import/flight-reader.ts` → `readFlightGridPreview(file)` →
  `{ rows: FlightRow[], skipped: {sheet,reason}[], warnings: GridWarning[] }`.
  `FlightRow = { kind, flightNo, airline, origin, destination, departsAt, arrivesAt, aircraft,
   capacity, baggageKg, cabinClass, netFare, currency, releaseDays, cancellationType, sheet, row }`.
- `server/contract-import/flight-plan.ts` → `planFlights(grid)` →
  `{ contracts, errors: PlanIssue[], warnings: PlanIssue[] }`, reusing `PlanIssue` and
  `MAX_ROWS_PER_IMPORT`; `MAX_NIGHTS_PER_RANGE` does not apply.
- Shared and unchanged: `excel-reader.ts:zipMember`, `grid-reader.ts` cell helpers (`texts`, `attr`,
  `asDate` — which is module-private today and must be exported), `xlsx.js`/`xlparse.js` in demo.

Invalid rows are listed in `preview.errors` and are not written; valid rows land with
`status = 'draft'` and go `active` only on confirm. That is S1-151 and S1-152 at import time.

**Excel template is not defined in the spec.** One standard template first (S1.17 F1). Headers must
carry every F1 field, including `type` (charter/scheduled), `release_days`, `cancellation_type`.
See QUESTION 17.

### 2.7 Marketplace price, markup chain and net-fare display

No new table. Reuse:

| Need | Reuse | Notes |
| --- | --- | --- |
| DMC mandatory marketplace price | `flight_departures.marketplace_price_minor` + trigger; `currencies.minor_units` | S1-154. The trigger refuses a DMC-loaded departure without a price. |
| Operator/DMC markup chain, default 0% | `server/pricing.ts:nightlySellMinor`, `nightlySellCents`, `platformFeeMinor`, `Markup`; `agencies.marketplace_markup_percent`, `agencies.platform_fee_percent` (011, both DEFAULT 0) | S1-155. No flight-specific percentage column in v1 (QUESTION 18). |
| Per-DMC/per-buyer margin | `marketplace_distribution_rules.platform_margin_percent` (011), `marketplace_applicable_margin()` | If flights join the marketplace, the hotel rule shape applies unchanged. |
| FX for net fare | `server/fx.ts:FxRate`, `loadCachedFreshRates`, `comparisonRates`; `GET/POST /api/admin/fx-rates` in `contract-routes.ts` | S1-096…098. |
| Price formatting | `parseMinor` / `formatMinor` / `normalizeDecimal` | One code path for TRY/EUR/USD/GBP. |

Chain order to confirm (QUESTION 18): the spec says "operatör/DMC markup zinciri"; the hotel
implementation applies platform margin, then agency markup, then platform fee. Demo `SC.FL.mk = 8`
is a demo value and must not be read as the product default (Step 1 Q4).

### 2.8 F4 / F5 / F6 storage

- **F4 flight tracking (S1-157):** needs an external API. Reuse `supplier_connections` rows with
  `kind = 'flight'` for the connection, plus a new `flight_departure_changes` table (departure id,
  old/new `departs_at`, source, received_at, detected_at, notified jsonb). Transfer-time update
  writes through the (not yet built) transfer sale. Depends on TR1 build and provider decision
  (Step 1 Q6) → slice FL1i is blocked until then.
- **F5 own analytics (S1-158):** pure read model. `seat load factor = seats_reserved / seats_allotment`,
  sales pace = `flight_bookings` grouped by day, profit per seat = `(total_minor − net_minor) / pax`.
  No table. QUESTION 7 (cost basis) still open.
- **F6 competitor analysis (S1-159):** new `flight_competitor_credentials` (agency_id, route or
  competitor, username_cipher, secret_cipher, key_version, created_by, last_used_at) encrypted with
  `server/mail/crypto.ts:encryptSecret`; every read/write/use writes `audit_logs`
  (`action = 'flight.competitor.use'`). Separate paid add-on key: a new module id in
  `server/permissions.ts` (`"flight_competitor"`), gated by `TOGGLE_GATED`. Not a column on
  `flight_contracts`.

### 2.9 Routes (hotel twins, `flights` prefix)

| New route | Twin to copy | Covers |
| --- | --- | --- |
| `POST /api/admin/flights/contracts` | `contractRouter.post("/api/admin/hotels/:id/contracts")` | S1-150 (400 on missing field, nothing written) |
| `GET /api/admin/flights/contracts`, `GET /:id` | `contractRouter` GET handlers | S1-153 (scope by `owner_agency_id`) |
| `POST /api/admin/flights/contracts/:id/fares` | rate-plan create in `contract-routes.ts` | S1-150, S1-152 (kind) |
| `POST /api/admin/flights/fares/:id/departures` | inventory write in `contract-routes.ts` | S1-152, S1-156 (release) |
| `PATCH /api/admin/flights/departures/:id` | new | S1-156 (release edit, audit) |
| `POST /api/flights/import/preview`, `POST /api/flights/import/:id/confirm`, `GET /api/flights/imports` | `contractImportRouter` preview/confirm/list | S1-151 |
| `POST /api/flights/bookings` | hotel booking create in `server/app.ts` | S1-152 overrun (409), S1-093 PNR/ticket |
| `GET /api/flights/analytics` | new read model | S1-158 |
| `POST /api/admin/flights/competitor/credentials` (+ use route) | `mail-routes.ts` vault pattern | S1-159 |

Guard order on every write: session → `effectivePermission("flight", …)` (403) →
`ownedFlight()` lookup (404 for a foreign id) → validate → `withTransaction` → `audit_logs`.
Helpers `ownerFor()` and `scope()` are local to `contract-import-routes.ts` today; share them
(TR1 § 2.5 makes the same point) instead of copying.

### 2.10 Existing tables this model touches

| Table | Change | Needed by |
| --- | --- | --- |
| `agencies` | none (reads `contract_services`, `marketplace_markup_percent`, `platform_fee_percent`) | S1-153, S1-155 |
| `dmc_contracts` | none (reads `services` for `'Flight'`) | S1-153 |
| `currencies` | none (reads `minor_units`) | all prices |
| `contract_imports` | `ADD COLUMN kind`; unique index gains `kind` | S1-151 |
| `audit_logs` | none (new action names only) | S1-150…159 |
| `ledger_entries` / `ledger_lines` (050) | none (flight booking posts through the existing booking approval path) | S1-093 |
| `supplier_connections` | none in v1 (F4 may add a credential column later) | S1-157 |
| `agency_module_toggles` | none (existing `flight` row) | S1-153 |
| `bookings` and its graph | **untouched** — new `flight_bookings` instead | S1-093 |
| `packages` / `package_modules` | **untouched** — permission packages, not travel packages | — |

### 2.11 Slice plan — one product task each, ≤ 1 migration each

Order is dependency order. Sizes are relative, not estimates in days.

| Slice | Scope (tables / routes / behaviour) | Migration? | Test IDs (full = ticked here) | Depends on |
| --- | --- | --- | --- | --- |
| **FL1a** | `flight_contracts` + `flight_fares`; form route `POST /api/admin/flights/contracts`, list/get; `ownedFlight()`; `effectivePermission("flight")` gate; audit | 1 | S1-150 **full**; S1-153 API half; S1-152 part (kind stored) | — |
| **FL1b** | `flight_departures`; charter-block trigger (`charter ⇒ allotment`, `scheduled ⇒ no allotment`); `allotment <= capacity`; release default | 1 | S1-152 part (block model only; closes in FL1g) | FL1a |
| **FL1c** | Excel import: `contract_imports.kind`, `flight-reader.ts`, `flight-plan.ts`, preview/confirm/list routes; `web/` import screen (pattern: `web/contract-import.js`) | 1 | S1-151 **full** | FL1a |
| **FL1d** | `marketplace_price_minor`/`marketplace_currency` mandatory for DMC-loaded departures (trigger + route + UI field) | 1 (ALTER) | S1-154 **full** | FL1a, FL1b |
| **FL1e** | Markup chain display + calculation on net fare (reuse `pricing.ts`), admin screen shows net/markup/sale; demo aligned to 0% or labelled | 0 | S1-155 **full** | FL1a |
| **FL1f** | Release + cancellation type: loader-set values, `PATCH` release with audit, edit UI | 0–1 | S1-156 **full** | FL1a, FL1b |
| **FL1g** | `flight_bookings` + `flight_booking_passengers`; booking route with atomic allotment decrement (409 `BLOCK_OVERRUN`); PNR/ticket/passenger list; ledger + audit | 1 | S1-093 **full**; S1-152 **full** (with FL1b) | FL1a, FL1b |
| **FL1h** | F5 read model: load factor, sales pace, profit per seat, rotation/aircraft profitability; `/api/flights/analytics` + screen | 0 | S1-158 **full** | FL1g, QUESTION 7 |
| **FL1i** | F4 tracking: `supplier_connections` flight connection, `flight_departure_changes`, change → transfer-time update + 4 notifications | 1 | S1-157 **full** | FL1g, TR1 build, QUESTION 6 (provider) |
| **FL1j** | F6 competitor analysis: separate `flight_competitor` module key, `flight_competitor_credentials` vault, every use audited, screen | 1 | S1-159 **full** | FL1a, QUESTION 8 |
| **FL1k** | Package link: package tables, package search tab, flight pre-fill, pax-room exact match, no auto-change | 1 (package tables) | S1-160…S1-163 **full** | FL1g + hotel/transfer sale; belongs to the S1.16 package stream |

Notes on the split:

- FL1a carries S1-150 whole. S1-153 is finished by FL1a for the API half; the UI half is a `web/`
  menu task and should be named explicitly in FL1a's acceptance so it is not hidden.
- S1-152 needs both FL1b (model) and FL1g (rejection at booking). It is closed in FL1g, with FL1b
  proving the triggers. Do not tick S1-152 after FL1b alone.
- S1-155 needs no migration. If per-contract markup overrides are later required, that is a small
  ALTER and a new slice, not a reason to add the column now.
- FL1i and FL1k are **not flight-only**. FL1i depends on transfer sales existing; FL1k is S1.16 and
  should be planned by the package owner. Listing them keeps the map complete.
- F6 (FL1j) is a separately priced add-on. It must not share the `flight` toggle.

### 2.12 What this model deliberately does not do

- No nightly inventory, no occupancy grid, no nationality matrix: a flight has dated departures and
  one price per fare.
- No seat-map table, no fare-rule engine, no GDS/NDC integration. Flights are loaded manually
  (S1.17 scope); the exit API is a separate spec, and this model only leaves room for it.
- No changes to `bookings`, `booking_price_snapshots`, `booking_guests` or `vouchers`.
- No travel-package tables in a flight slice; FL1k owns them.
- No competitor scraping logic in FL1j's first slice beyond credentials + audit + gated screen.
- No automatic change on flight time change or cancellation (S1-162): the system records and
  notifies, the seller decides.

### 2.13 New open questions from Step 2 (none decided here)

Step 1 Q1–Q10 stay open. Step 2 adds:

- **Q11** A flight sale cannot reuse `bookings` (hotel FKs are `NOT NULL`). Confirm the new
  `flight_bookings` table instead of widening `bookings` with nullable hotel columns. Widening
  touches every hotel route, four FKs and `booking_price_snapshots`' PK.
- **Q12** One `flight_fares` table with `kind = charter|scheduled`, or two tables? One table plus a
  trigger is proposed because the fields are identical.
- **Q13** Is the S1-154 marketplace price per **departure** (proposed) or per **contract/fare**? Is
  it the DMC's sell price, or a separate marketplace-only number (Step 1 Q3)?
- **Q14** Timezone: the spec gives "tarih-saat" only. Does the loader enter local airport time, and
  which IANA zone does the server use for `departs_at`? Airport table or per-fare offset?
- **Q15** Is a separate `flight_price_snapshots` needed, or are the three frozen minor columns on
  `flight_bookings` enough? (The package snapshot in FL1k may change this.)
- **Q16** Is `pnr` unique per departure, per contract, or globally? Proposed: per departure, partial
  unique index.
- **Q17** Excel template: exact headers, one sheet per contract, how a charter series (recurring days)
  is expressed without listing every date. Until answered, FL1c accepts explicit dates only.
- **Q18** Markup chain order and scope: platform margin → agency markup → platform fee, or operator
  markup → DMC markup only? And does a flight contract ever override the agency percentage?
- **Q19** (a) Is `flight_contracts.dmc_contract_id` `NOT NULL`? (b) Who owns the "Flight" menu item
  when the DMC toggle is on but `dmc_contracts.services` lacks `'Flight'`? TR1 Q11 found the same
  split between `agencies.contract_services` (073) and `dmc_contracts.services` (079). Pick one
  source before FL1a wires the gate.
- **Q20** S1-162: when a flight is cancelled, is the package/transfer sale left `pending` with a
  seller task, or set to a new `at_risk` state? Not in spec; no state is invented here.
- **Q21** Are Basic/Flex/Flex Plus fare families product data (a `fare_family` column on
  `flight_fares`, each with its own bag/changes/refund rules), or demo-only? S1.17 F1 lists
  "sınıf" (class) only. Not modelled until answered.

## Step 3 — Given/When/Then test spec, build order and open questions

Tests first. On today's base every flight request below answers 404: no route, no table, no screen.
Each block names the smallest shape that closes the gap and the tests that prove it. Nothing in this
step is implemented here. Questions stay questions; a test that depends on an unanswered question is
marked `TBD(Qn)` and is **not written** until the owner decides.

Test names follow the existing `S1-1NN <letter> <sentence>` convention (`tests/server/booking-history.integration.test.ts`
`:84` is the model), so a name list stays greppable and no two files reuse a name. Server tests run
through `npm run test:server` (`tsx --test tests/server/*.test.ts`); browser tests are plain
`node tests/e2e/<file>.e2e.mjs` and must be added to the webcheck workflow, like
`.github/workflows/bed4book-web-ui.yml:134` does for `packages-search.e2e.mjs`.

### 3.0 Corrections to the Step 1 map (found while writing the spec)

Three rows move. The spec text did not change; the code reading was too coarse.

| ID | Step 1 said | Actually in product | Consequence |
| --- | --- | --- | --- |
| S1-160 | DEMO ONLY | **PARTIAL.** `web/app.js:productTabs()`, `packagesPanel()`, `packageResults()`, `packageRules()`; test ids `pkg-nationality`, `pkg-residence`, `pkg-board`, `pkg-currency`, `add-room`, `room-row`; five tabs and the flight strip exist. Submit answers "Paket arama servisi bağlı değil. Sonuç uydurulmaz." Browser tests `tests/e2e/packages-search.e2e.mjs` **S1-160a…S1-160d** already run in CI webcheck. | The tab shell is BUILT. Do not add new `S1-160a…d` names: reuse them. Only the flight strip's real data test is new (`S1-160e`). |
| S1-161 | DEMO ONLY | **NOT BUILT.** The strip is literal placeholders (`Gidiş: [tarih · saat]`, `Havalimanı: [kalkış → varış]`), the package card shows `[fiyat]` and its `Seç` button is `disabled` with title "Seçilecek paket yok". | No pre-fill, no package price. |
| S1-163 | DEMO ONLY | **NOT BUILT.** `rooms` in `packagesPanel()` holds `{adults: 2}` and is capped at five; nothing compares room guests to flight passengers. | No match rule in product. |

Also confirmed by name: `server/` contains no flight route, no flight table and no flight symbol.
`server/permissions.ts:7` has the `"flight"` module, `:43` gates it in `TOGGLE_GATED`, and
`server/report-routes.ts:71` lists `"flight"` only as a report kind. `src/` stays demo-only and is
never evidence for a BUILT row.

### 3.1 Test files

| File | Kind | Covers | Mirrors |
| --- | --- | --- | --- |
| `tests/server/flight-contract.integration.test.ts` | HTTP + DB | S1-150, S1-153 (API half), S1-152 (kind stored) | `tests/server/contract-import.integration.test.ts` (`call()`, `skip`, `TRUNCATE`) |
| `tests/server/flight-departures.integration.test.ts` | DB triggers + HTTP | S1-152 (model), S1-154, S1-156 | `tests/server/commercial-terms.integration.test.ts` |
| `tests/server/flight-excel.test.ts` | unit, no DB | S1-151 (reader + planner) | `tests/server/contract-excel.test.ts` (`member()` workbook builder) |
| `tests/server/flight-import.integration.test.ts` | HTTP + DB | S1-151 (preview/confirm/duplicate) | `tests/server/contract-import.integration.test.ts` |
| `tests/server/flight-booking.integration.test.ts` | HTTP + DB | S1-152 (overrun, closes here), S1-093 (ticket/PNR/ledger) | `tests/server/booking.integration.test.ts` |
| `tests/server/flight-pricing.integration.test.ts` | HTTP + DB | S1-155 | `tests/server/dmc-markup.integration.test.ts` |
| `tests/server/flight-analytics.integration.test.ts` | HTTP + DB | S1-158 | `tests/server/reports.integration.test.ts` |
| `tests/server/flight-tracker.integration.test.ts` | HTTP + DB | S1-157 (blocked, see G8) | `tests/server/booking-reminders.integration.test.ts` |
| `tests/server/flight-competitor.integration.test.ts` | HTTP + DB | S1-159 | `tests/server/ai-owner.integration.test.ts` (vault + audit style) |
| `tests/server/flight-package.integration.test.ts` | HTTP + DB | S1-161, S1-162, S1-163 | `tests/server/booking.integration.test.ts` |
| `tests/e2e/flight-admin.e2e.mjs` | browser | S1-150 form, S1-153 menu, S1-156 edit | `tests/e2e/hotel-inventory.e2e.mjs` |
| `tests/e2e/packages-search.e2e.mjs` (extend) | browser | S1-160e, S1-161, S1-163 | existing file, names `S1-160a…d` kept |
| `tests/e2e/flight-competitor.e2e.mjs` | browser | S1-159 screen hidden/visible | `tests/e2e/department-menu.e2e.mjs` |

`tests/server/audit-coverage.integration.test.ts` also gains the new action names. That file exists to
prove every sensitive write is audited; a new route with no entry there is an incomplete slice.

### 3.2 Hazards the tests must pin, not paper over

1. **Two scope sources, two spellings.** `agencies.contract_services` (073) stores `'flight'`;
   `dmc_contracts.services` (079) stores `'Flight'` (`server/onboarding-routes.ts:SERVICES`). A naive
   `includes("flight")` against 079 is always false, so a flight-only DMC would be refused. Each
   test seeds its own spelling and the gate must normalise case. Same hazard TR1 G4 records.
2. **"Nothing written" means nothing sellable.** The preview already inserts a `contract_imports` row
   (hotel behaviour). After a flight preview, `flight_contracts`, `flight_fares` and
   `flight_departures` must be empty; the import row is expected.
3. **Block overrun must be an atomic `UPDATE`.** `CHECK (seats_reserved <= seats_allotment)` alone
   turns a race into a 500. The route must run
   `UPDATE flight_departures SET seats_reserved = seats_reserved + $n WHERE id = $1 AND seats_reserved + $n <= seats_allotment`
   and map `rowCount = 0` to `409 BLOCK_OVERRUN`. Two parallel requests of the last seat must give
   one 201 and one 409.
4. **`NULL` allotment is meaningful and must not be expressible for charter.** `seats_allotment IS NULL`
   means "scheduled, no block". A `CHECK` cannot compare a non-NULL with a parent row, so a trigger
   (pattern `006_contracts_nationality.sql:contract_rate_plans_check()`) rejects
   `charter` + `NULL` and `scheduled` + non-NULL. The trigger is tested by **direct SQL insert**, not
   only through the route, because the route is not the only writer.
5. **Marketplace price is conditionally mandatory.** The column is nullable for operator loads and
   `NOT NULL` for DMC loads (`loaded_by_agency_id <> owner_agency_id`). Test both the route (400/422)
   and the trigger (direct SQL). See Q3 and Q13.
6. **`timestamptz` is UTC.** Tests seed UTC and assert UTC in JSON. Any local-time presentation is a
   `web/` concern (Q14). A test that "fixes" a timezone by adding hours would hide the bug.
7. **Cancellation type applies from the loader, not from `now()`.** A test must seed
   `loaded_by_agency_id = operator` and then confirm that a DMC cannot change the type.

### G1 — S1-150: contract form, 400 on a missing field, nothing written

**NOT BUILT.** No flight route on base.

Build: `validateFlightContract(body)` in `server/validation.ts` (sibling of
`validateRatePlanTerms`), then `POST /api/admin/flights/contracts` with the guard order of § 2.9:
session → `effectivePermission("flight")` → validate → `withTransaction` (contract + fares) →
`audit_logs` (`flight_contract.created`, with fare count). Validation throws **before** the first
`INSERT`, so "nothing written" holds by construction.

File: `tests/server/flight-contract.integration.test.ts`, names `S1-150a…f`.

```
Given DMC A with Flight scope and a master_agency token of A
 When it posts /api/admin/flights/contracts with code, name, currency EUR,
      cancellationType "no_show", validFrom <= validTo and two fares (one charter, one scheduled)
 Then 201 and exactly one flight_contracts row status draft
  And exactly two flight_fares rows, kinds charter and scheduled
  And one audit row action flight_contract.created with the fare count
Given the same request with "currency" removed
 Then 400 INVALID_FLIGHT_CONTRACT with fields.currency
  And count(flight_contracts) and count(flight_fares) are unchanged
Given cancellationType "flexible" (not one of the three spec values)
 Then 400 and nothing written
Given a fare with origin_iata equal to destination_iata
 Then 400 and neither the contract nor the other fare exists
Given (owner_agency_id, code) already exists
 Then 409 FLIGHT_CONTRACT_DUPLICATE and no fare rows from this request
Given validFrom 2027-05-01 and validTo 2027-04-01
 Then 400 and nothing written
```

### G2 — S1-151: Excel upload, valid rows load, invalid rows are listed and stay offline

**NOT BUILT.** Reader and planner are hotel-shaped (§ 2.6).

Build: `server/contract-import/flight-reader.ts:readFlightGridPreview()`,
`server/contract-import/flight-plan.ts:planFlights()`, and the three `contractImportRouter` twins at
`/api/flights/import/*` filtered by `kind = 'flight'`. `contract_imports.kind` plus the widened
unique index (§ 2.6) land in the same migration as the reader wiring, because a confirmed hotel file
with identical bytes must not block a flight file.

Files: `tests/server/flight-excel.test.ts` (`S1-151a…e`, unit) and
`tests/server/flight-import.integration.test.ts` (`S1-151f…m`).

```
Given a workbook with 3 valid flight rows and 1 row whose "flight_no" is empty
 When readFlightGridPreview(file) runs
 Then 3 FlightRow values and skipped[] holds {sheet, row, reason} for the bad row
Given the same grid goes to planFlights()
 Then errors[] names that row and only the 3 valid rows are planned
Given the grid has a charter row with no allotment and a scheduled row with an allotment
 Then the planner adds one error per row (the split is S1-152, the planner refuses first)
Given the workbook has no flight sheet
 Then NO_FLIGHTS_FOUND and skipped[] says which sheets were tried
Given a plan above MAX_ROWS_PER_IMPORT (300 000)
 Then TOO_MANY_ROWS, no partial plan
When the DMC posts the workbook to /api/flights/import/preview
 Then 201 with importId, sha256 and three planned fares
  And flight_contracts, flight_fares and flight_departures are still empty
  And exactly one contract_imports row exists with kind = "flight"
Given confirm with every planned index selected
 Then 200 and exactly three flight_fares rows status active under one flight_contracts row
  And no row exists for the invalid row's (flight_no, route, cabin_class)
Given confirm is repeated with the same importId
 Then 409 ALREADY_CONFIRMED and no extra rows
Given the same bytes were already confirmed as a hotel import
 Then the flight preview answers 201 (the kind column keeps the two pipelines independent)
Given the same bytes are confirmed twice as flight imports
 Then 409 DUPLICATE_IMPORT with importId
Given the upload is not a zip, or has no bytes
 Then 422 INVALID_XLSX / 400 FILE_REQUIRED and nothing written
Given the same bytes are previewed twice
 Then both previews are byte-identical (the reader is deterministic; no AI on this path)
```

Partial publish of a file with mixed valid/invalid rows is **TBD(Q1)**: `S1-151j` asserts the
current reading ("valid rows confirm, invalid rows listed") and is written only after Q1 is answered.

### G3 — S1-152: charter block and scheduled net fare stay separate; block overrun is rejected

**NOT BUILT.** Closes in two slices: model + triggers in FL1b, rejection at booking in FL1g.

Files: `tests/server/flight-departures.integration.test.ts` (`S1-152a…d`),
`tests/server/flight-booking.integration.test.ts` (`S1-152e…g`).

```
Given an active charter fare with capacity 180
 When a departure is inserted with seats_allotment 60
 Then the row exists and seats_allotment / capacity are stored, not derived
Given the same fare with seats_allotment NULL
 Then the trigger rejects it (direct SQL), because charter requires a block
Given a scheduled fare
 When a departure is inserted with seats_allotment 60
 Then the trigger rejects it (direct SQL), because scheduled has no block
Given a departure with seats_allotment 181 on a capacity-180 fare
 Then the trigger rejects it (allotment <= capacity)
Given a charter departure with seats_allotment 60, seats_reserved 59
 When a booking for 2 passengers is posted
 Then 409 BLOCK_OVERRUN and seats_reserved is still 59
  And no flight_bookings row exists
Given the same departure with 1 seat left
 When two bookings for 1 passenger run in parallel
 Then exactly one answers 201, the other 409 BLOCK_OVERRUN
  And seats_reserved is exactly 60
Given a scheduled departure (seats_allotment NULL)
 When any number of bookings is posted
 Then no BLOCK_OVERRUN is ever raised (the block rule does not apply)
```

`S1-152g` is the test that stops the overrun guard from leaking onto scheduled flights.

### G4 — S1-153: Flight off ⇒ no menu, no action, no API; another DMC's flight = 404

**PARTIAL.** `effectivePermission("flight", …)` exists; nothing calls it for flights; the menu is
rendered client-side only.

Build: one `assertFlightScope(req)` (reads one decided source, Q19b, normalises case) used by every
flight write and by `GET`; `ownedFlight(pool, req, sql, id)` shaped like `ownedHotel()` in
`server/admin-routes.ts`, returning **404** for a foreign id. The `web/` menu item is hidden by
`effectiveModules`, not by a CSS class.

Files: `tests/server/flight-contract.integration.test.ts` (`S1-153a…e`) and
`tests/e2e/flight-admin.e2e.mjs` (`S1-153f`).

```
Given DMC A whose effective "flight" is false
 When it calls GET /api/admin/flights/contracts or POST /api/admin/flights/contracts
 Then 403 FLIGHT_SCOPE_MISSING, and no row is written
Given DMC A has the DMC flight toggle on but its package matrix has no "flight" row
 Then the same 403 (effective permission = contract ∩ matrix ∩ toggle ∩ role)
Given DMC B owns contract X and DMC A holds a valid flight scope
 When A calls GET /api/admin/flights/contracts/X
 Then 404, with the same body a non-existent id returns (not 403, not 400)
Given A posts a booking for B's departure id
 Then 404 and nothing is written
 Given the operator turns the flight toggle on for A only
 Then A's menu shows the Flight entry and B's does not (browser, S1-153f)
Given the DMC contract has "Flight" in dmc_contracts.services but agencies.contract_services lacks "flight"
 Then the answer follows Q19b — TBD(Q19), not written
```

### G5 — S1-154: a DMC upload must carry a marketplace price; a block without a price is not saved

**NOT BUILT.** Column and trigger land in FL1d.

Files: `tests/server/flight-departures.integration.test.ts`, names `S1-154a…e`.

```
Given a contract with loaded_by_agency_id = DMC A = owner_agency_id
 When a departure is saved without marketplace_price_minor
 Then 422 MARKETPLACE_PRICE_REQUIRED and no departure row exists
Given the same departure with marketplace_price_minor = 12000 and currency EUR
 Then 201 and both columns are stored exactly (minor units, no float)
Given a contract loaded by the operator (loaded_by_agency_id = operator)
 When a departure is saved without a marketplace price
 Then 201 (the rule applies to DMC loads only)
Given a DMC-loaded contract
 When a departure is inserted by direct SQL with marketplace_price_minor NULL
 Then the trigger rejects it
Given a marketplace price in a currency absent from currencies
 Then 400 and nothing written
```

Whether the price is per departure or per fare, and what it means (DMC sell price vs a separate
marketplace number), is **TBD(Q3, Q13)**. `S1-154b` is written against the proposed per-departure
column and is revisited if Q13 changes the model.

### G6 — S1-155: net fare plus operator/DMC markup chain, default 0 %

**PARTIAL.** `server/pricing.ts:nightlySellMinor` and `platformFeeMinor` exist and the percentages
default to 0 (`011_marketplace_price_chain.sql`). No flight route uses them. Demo
`SC.FL.mk = 8` is a demo value and must not be read as the product default.

File: `tests/server/flight-pricing.integration.test.ts`, names `S1-155a…e`.

```
Given a new DMC with marketplace_markup_percent 0 and platform_fee_percent 0
 And a flight fare with net 100.00 EUR
 When the operator reads the sale price
 Then the sale price is 100.00 EUR exactly (sell == net, no rounding drift)
Given marketplace_markup_percent 10 and net 100.00 EUR
 Then the sale price is 110.00 EUR and the audit/snapshot shows markup 10.00 EUR
Given markup 7.5 % and net 999.99 EUR
 Then the result equals Math.round((netMinor * 107500) / 100000) — the same code path, asserted to the minor unit
Given platform_fee_percent 2 and markup 10 on net 100.00
 Then the chain applies margin, then markup, then fee, in that order (Q18 pins the order)
Given the demo fare list
 Then SC.FL.mk is 0 or the screen labels it a demo value (Q4) — TBD(Q4)
```

Order and whether a flight contract may override the agency percentage is **TBD(Q18)**; the
0 %-default assertion itself is not in doubt (spec S1.17 F3 and S1.10).

### G7 — S1-156: release and cancellation type from the loader; release is editable afterwards

**NOT BUILT.** Columns land with FL1a/FL1b; the `PATCH` and the UI land in FL1f.

File: `tests/server/flight-departures.integration.test.ts` (`S1-156a…e`), plus one browser check in
`tests/e2e/flight-admin.e2e.mjs` (`S1-156f`).

```
Given a contract loaded by DMC A with release_days 7 and cancellation_type "cancellable"
 When a departure is created without an override
 Then the departure's effective release is 7 and its cancellation type reads "cancellable"
Given the loader (DMC A) PATCHes release to 14 on one departure
 Then 200, only that departure changes, the contract row is untouched
  And one audit row action flight_departure.release_changed with before 7 and after 14
Given the operator PATCHes the same departure's release
 Then the answer follows Q19/Q5 ownership rules — TBD, not written until decided
Given a contract with cancellation_type "partially_cancellable" and policy {deadlineHours: 48, penaltyPercent: 50}
 Then the policy is stored verbatim (no default filled in, no rounding)
Given a DMC that did not load the contract tries to PATCH the release
 Then 404 (it does not see the row) and no audit row
Given the contract's release was edited on one departure only
 Then a second departure still shows the contract default
```

"Partially cancellable" has no field definition in the spec. **TBD(Q5)**: no test asserts a partial
*amount* until the owner names the fields.

### G8 — S1-157: flight time change updates the transfer time and notifies four parties

**NOT BUILT and blocked.** Needs an external flight-data provider (Q6) and a transfer sale (TR1 still
analysis). FL1i cannot start before both. The spec is written now so the slice has acceptance
criteria; the test file is created with FL1i, not with FL1g.

File: `tests/server/flight-tracker.integration.test.ts`, names `S1-157a…e`.

```
Given a live departure D linked to a sold transfer T with pickup at D.departs_at - 3h
 When the provider reports D.departs_at moved 90 minutes later
 Then one flight_departure_changes row holds old and new instants and the source
  And T.pickup_at moves by exactly 90 minutes, once (not twice on a repeated poll)
  And the change is not applied a second time when the same payload arrives again
Given the same change
 Then four notifications exist: driver, guide, agency, hotel
  And none of them carries a net fare or supplier identity
Given a provider outage
 Then the poll records the failure and writes no change row
Given a flight cancellation is reported
 Then no package or transfer row is modified (S1-162) and the seller is notified
Given the departure has no sold transfer
 Then the change row exists and no transfer is modified
```

### G9 — S1-158: load factor and sales-pace report agrees with the sales

**NOT BUILT.** Pure read model (FL1h), `/api/flights/analytics`.

File: `tests/server/flight-analytics.integration.test.ts`, names `S1-158a…f`.

```
Given a charter departure with allotment 60 and three approved bookings of 4, 2 and 1 passengers
 When the operator reads /api/flights/analytics
 Then seats_reserved is 7 and load factor is 7/60, computed from flight_bookings, not a counter
Given one of those bookings is cancelled
 Then seats_reserved drops by its passenger count and the cancelled row is excluded
Given a scheduled departure with seats_allotment NULL
 Then the report marks load factor "n/a" and does not divide by NULL or by zero
Given bookings on 2027-05-01 and 2027-05-02
 Then sales pace has one bucket per day and the bucket sums equal the booking pax per day
Given the same departure is sold by two agencies
 Then the operator sees the combined figures and each agency sees only its own
Given the report is read by a DMC
 Then no cost column (net fare, markup, profit) appears in the response
Given profit per seat is requested
 Then its cost basis follows Q7 — TBD(Q7), not written
```

`S1-158e` is the tenant-isolation test; it must fail if a DMC sees another agency's seats.

### G10 — S1-159: F6 off ⇒ screen hidden; credentials encrypted; every use audited

**NOT BUILT.** Separate paid add-on key, vault and audit land in FL1j.

Build: `"flight_competitor"` module in `server/permissions.ts` + `TOGGLE_GATED`; table
`flight_competitor_credentials` with `*_cipher` columns encrypted by
`server/mail/crypto.ts:encryptSecret`; every read/write/use writes `audit_logs`
(`flight.competitor.use`).

Files: `tests/server/flight-competitor.integration.test.ts` (`S1-159a…e`) and
`tests/e2e/flight-competitor.e2e.mjs` (`S1-159f`).

```
Given a DMC with F1–F5 on and "flight_competitor" off
 When it calls the competitor route or opens the menu
 Then 403 COMPETITOR_SCOPE_MISSING and no screen entry is rendered (S1-159f)
Given F1–F5 off and "flight_competitor" on
 Then the flight contract route still answers 403 (the two keys are independent, S1.17 decision)
Given a credential is saved
 Then the stored columns are ciphertext; the plaintext appears in no column of any table
  And GET of the credential returns no secret, only a masked name and last_used_at
Given a competitor lookup runs
 Then one audit row action flight.competitor.use names the actor and the credential id, never the secret
Given the operator lists a DMC's credentials
 Then the operator sees that a credential exists but cannot read the DMC's password
Given the vault key version rotates
 Then old rows still decrypt (key_version column) and the use is audited
```

Retention and vault choice are **TBD(Q8)**; `S1-159e` asserts the spec sentence only
("operatör DMC şifresini görmez").

### G11 — S1-093: net-fare Flight department, per-DMC one-click toggle, default off

**PARTIAL.** The toggle gate exists (`TOGGLE_GATED`); no department, ticket or PNR.

File: `tests/server/flight-booking.integration.test.ts` (`S1-093a…f`), plus
`tests/e2e/flight-admin.e2e.mjs` (`S1-093g`).

```
Given a new DMC
 Then effectivePermission("flight", …) is false and no Flight menu entry is rendered
Given the operator enables flight for DMC A in one action
 Then A's effective permission is true, DMC B stays false, and one audit row records the toggle
Given a flight booking is approved
 Then flight_bookings holds pnr, ticket_no and pax_count, and the passenger list equals the pax count
  And ledger entries post through the existing booking approval path (no new ledger table)
Given the same PNR is entered on a second booking of the same departure
 Then 409 DUPLICATE_PNR (scope per Q16) — TBD(Q16)
Given the same PNR is used on a different departure
 Then the answer follows Q16 — TBD(Q16), not written
Given the flight toggle is on and the DMC buys a ticket
 Then the DMC sees its own sale price only, never the net fare
```

### G12 — S1-160: package tab and search fields

**PARTIAL** — see 3.0. Names `S1-160a…d` already exist in
`tests/e2e/packages-search.e2e.mjs` and already run in CI. They are **not** redefined here.
One test is new:

```
Given a sold flight with number, departure and return instants, airports and 5 passengers
 When the package tab loads
 Then the strip shows those values, not the placeholders
 And "Uçuşu değiştir" opens the flight list for the same route
Given no flight is selected
 Then the strip keeps its empty state and the results stay empty (no invented result)
```

Name: `S1-160e` (browser, same file). `S1-160e` depends on FL1k and on a flight list endpoint.

### G13 — S1-161: selecting a flight pre-fills hotel dates and shows one package price

**NOT BUILT.** FL1k, S1.16 owner. File `tests/server/flight-package.integration.test.ts`
(`S1-161a…e`) and browser `S1-161f` in `packages-search.e2e.mjs`.

```
Given a selected flight departing 2027-05-01 08:00 and returning 2027-05-08 22:00
 When the package search form renders
 Then check-in is 2027-05-01, check-out is 2027-05-08 and the night count is 7
Given the user edits the dates
 Then the edited dates win (pre-fill, not a lock) and the night count follows the edit
Given a hotel, a flight and a transfer are chosen
 Then the agency sees exactly one package price and no flight net fare, no markup line
Given the package price is computed
 Then it equals hotel + flight + transfer for the same occupancy and currency
Given the agency is DMC-owned
 Then no net cost of any component appears in the response
Given the loader entered a flight price in EUR and the package currency is TRY
 Then FX is applied once with the cached rate (S1-096…098), not per component
```

Whether the package price includes the transfer and whether any net is ever disclosed is
**TBD(Q9)**. Night-count and DST handling is **TBD(Q14)**. `S1-161d` is written against the
proposed structure and is revisited if Q9 changes it.

### G14 — S1-162: no automatic change on flight change or cancellation; the loader's cancellation applies

**NOT BUILT.** Only note text today.

File: `tests/server/flight-package.integration.test.ts`, names `S1-162a…d`.

```
Given a sold package and a flight cancelled at the source
 When the cancellation is recorded
 Then the package booking row, its price and its hotel/transfer rows are unchanged (byte-for-byte snapshot)
  And no ledger entry is posted and no voucher is voided
Given the same cancellation
 Then the seller receives a task/notification and the package status is not auto-set
Given the package is cancelled by the seller
 Then the loader's cancellation_type is applied, and with none it is "no_show" (full, non-refundable)
Given the loader's type is "partially_cancellable"
 Then the policy stored with the contract is applied to the amount — fields TBD(Q5)
```

Whether the package gains a new `at_risk` state is **TBD(Q20)**. `S1-162b` asserts only what the
spec says (notification, no automatic change) and not a state name.

### G15 — S1-163: passenger-room exact match (5/4, 5/5, 5/6)

**NOT BUILT** in product; the demo enforces it (`SC.placed`, `A.sc2pkGo`) and is not evidence.

File: `tests/server/flight-package.integration.test.ts` (`S1-163a…e`) and browser
`packages-search.e2e.mjs` (`S1-163f`).

```
Given a flight with 5 passengers and rooms holding 4 guests
 When the package screen renders and the user tries to book
 Then the screen says "1 yolcu yerleştirilmedi" and the booking control is disabled
  And POST /api/flights/package-bookings answers 422 PASSENGERS_NOT_PLACED and writes nothing
Given 5 passengers and rooms holding 5 guests
 Then booking is enabled (other sale conditions permitting) and the POST succeeds once
Given 5 passengers and rooms holding 6 guests
 Then the screen rejects with an explanatory error and the POST answers 422 ROOM_OVERFILL
Given the client is bypassed and the POST carries 6 guests for 5 passengers
 Then the server rejects it too (the rule is not client-only)
Given a guest is moved between rooms without changing the total
 Then the match result does not change (only the total matters)
```

`S1-163d` is the test that satisfies "yalnız arayüz taslağı kapsamına girmez" (S1.16): the rule is
server-side, and Q10 asks the owner to confirm.

### 3.3 Open questions, consolidated (none decided here)

Step 1 Q1–Q10 and Step 2 Q11–Q21 stay open. This table says where each one bites, so an answer
unblocks a named test instead of a vague "later".

| Q | Question | Blocks |
| --- | --- | --- |
| Q1 | Mixed workbook: publish valid rows and hold bad ones, or block the file? | `S1-151j` |
| Q2 | "Block overrun": sold vs allotment per departure, block per flight or per date? | `S1-152e…g` (model) |
| Q3 | Is "marketplace price" the DMC sell price or a separate field? | `S1-154b`, `S1-155a` |
| Q4 | Confirm product default markup 0 %; align demo `SC.FL.mk = 8` or label it | `S1-155e` |
| Q5 | What fields define "partially cancellable"? | `S1-156d`, `S1-162d` |
| Q6 | Which flight-data provider, and is F4 later-phase? | `S1-157a…e` (whole G8) |
| Q7 | "Profit per seat": net fare only, or net + allocated platform cost? | `S1-158f` |
| Q8 | Which vault/key management and what audit retention for F6? | `S1-159d…e` |
| Q9 | Does the package price include transfer; may an agency ever see a net? | `S1-161d…e` |
| Q10 | Confirm over-placement is rejected client **and** server side | `S1-163d` |
| Q11 | New `flight_bookings` vs widening `bookings` | all of G11, G13–G15 |
| Q12 | One `flight_fares` with `kind` vs two tables | `S1-152a…c` |
| Q13 | Marketplace price per departure or per fare? | `S1-154a…d` |
| Q14 | Timezone source for `departs_at`; airport table or offset? | `S1-161a…b`, `S1-157a` |
| Q15 | Separate `flight_price_snapshots` or the three frozen columns? | `S1-152e`, `S1-162a` |
| Q16 | PNR unique per departure, contract or global? | `S1-093d…e` |
| Q17 | Excel template headers; how a charter series avoids listing every date | `S1-151a…f` |
| Q18 | Markup chain order and whether a contract may override the agency % | `S1-155d` |
| Q19 | (a) `dmc_contract_id` NOT NULL? (b) which scope source wins? | `S1-153e`, `S1-156c` |
| Q20 | On cancellation, leave the package `pending` with a task or add `at_risk`? | `S1-162b` |
| Q21 | Are Basic/Flex/Flex Plus fare families product data or demo-only? | `S1-150a` (extra fare), `S1-155` |

### 3.4 Build order for the tests

1. **FL1a** — `flight-contract.integration.test.ts`: G1 (`S1-150a…f`), G4 API half (`S1-153a…d`),
   `S1-152a` (kind stored). G1 fails first with 404, passes when the route exists.
2. **FL1b** — `flight-departures.integration.test.ts`: `S1-152b…d` (trigger tests, direct SQL),
   `S1-156a`, `S1-156e`.
3. **FL1c** — `flight-excel.test.ts` (unit, `S1-151a…e`) before `flight-import.integration.test.ts`
   (`S1-151f…i`, `S1-151k…m`). Unit first because the reader is pure.
4. **FL1d** — `S1-154a…e`.
5. **FL1e** — `flight-pricing.integration.test.ts`: `S1-155a…d`.
6. **FL1f** — `S1-156b…d`, `S1-156f`; add `flight-admin.e2e.mjs`.
7. **FL1g** — `flight-booking.integration.test.ts`: `S1-152e…g` (S1-152 closes here),
   `S1-093a…f`; `flight-analytics` seeds depend on this file's booking helper.
8. **FL1h** — `S1-158a…e`.
9. **FL1i** — `S1-157a…e`, only after Q6 and TR1.
10. **FL1j** — `S1-159a…f`.
11. **FL1k** — `S1-161`, `S1-162`, `S1-163`, `S1-160e`.

Rule: a slice is done when its own names pass **and** `tests/server/audit-coverage.integration.test.ts`
still passes with the new action names.

### 3.5 Test-name index (one id, one owner)

| Test ID | Test names (planned) | File(s) | Slice |
| --- | --- | --- | --- |
| S1-150 | `S1-150a…f` | `flight-contract.integration.test.ts`, `flight-admin.e2e.mjs` | FL1a |
| S1-151 | `S1-151a…m` | `flight-excel.test.ts`, `flight-import.integration.test.ts` | FL1c |
| S1-152 | `S1-152a…g` | `flight-departures.integration.test.ts`, `flight-booking.integration.test.ts` | FL1b + FL1g |
| S1-153 | `S1-153a…f` | `flight-contract.integration.test.ts`, `flight-admin.e2e.mjs` | FL1a + menu task |
| S1-154 | `S1-154a…e` | `flight-departures.integration.test.ts` | FL1d |
| S1-155 | `S1-155a…e` | `flight-pricing.integration.test.ts` | FL1e |
| S1-156 | `S1-156a…f` | `flight-departures.integration.test.ts`, `flight-admin.e2e.mjs` | FL1f |
| S1-157 | `S1-157a…e` | `flight-tracker.integration.test.ts` | FL1i (blocked) |
| S1-158 | `S1-158a…f` | `flight-analytics.integration.test.ts` | FL1h |
| S1-159 | `S1-159a…f` | `flight-competitor.integration.test.ts`, `flight-competitor.e2e.mjs` | FL1j |
| S1-093 | `S1-093a…g` | `flight-booking.integration.test.ts`, `flight-admin.e2e.mjs` | FL1g |
| S1-160 | `S1-160a…d` (exist) + `S1-160e` | `packages-search.e2e.mjs` | FL1k |
| S1-161 | `S1-161a…f` | `flight-package.integration.test.ts`, `packages-search.e2e.mjs` | FL1k |
| S1-162 | `S1-162a…d` | `flight-package.integration.test.ts` | FL1k |
| S1-163 | `S1-163a…f` | `flight-package.integration.test.ts`, `packages-search.e2e.mjs` | FL1k |

Count: 15 spec IDs, 15 rows, each row appears once. `S1-152` is the only ID split across two files,
and it names both.

## Next steps

- **Step 4** — self-check that every spec ID appears exactly once across Step 1 (map), Step 2
  (slices) and Step 3 (test names); check the PR body matches; mark PR #245 ready.

## Verification of Step 2

- Every symbol named above was read in the file that contains it: `001_initial.sql`,
  `003_draft_sessions_vouchers.sql`, `006_contracts_nationality.sql`, `011_marketplace_price_chain.sql`,
  `020_contract_imports.sql`, `060_supplier_connections.sql`, `073_permission_engine.sql`,
  `079_dmc_contract.sql`, `server/pricing.ts`, `server/permissions.ts`, `server/admin-routes.ts`,
  `server/mail/crypto.ts`, `src/updates/u011-flight-ui.js`, `src/updates/u010b-showcase-v2-ui.js`.
- No SQL file was added. No migration number or M-ID reserved. No product code touched.
- Every Step 1 test ID appears in at least one slice, or is explicitly marked as owned elsewhere:
  S1-150 FL1a · S1-151 FL1c · S1-152 FL1b+FL1g · S1-153 FL1a · S1-154 FL1d · S1-155 FL1e ·
  S1-156 FL1f · S1-157 FL1i · S1-158 FL1h · S1-159 FL1j · S1-093 FL1g · S1-160…163 FL1k.
