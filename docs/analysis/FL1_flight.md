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

## Next steps

- **Step 3** — Given/When/Then test spec for every ID in Step 1 (server integration + web e2e where
  UI is named), with the questions kept as questions.
- **Step 4** — self-check that every spec ID appears exactly once; PR ready.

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
