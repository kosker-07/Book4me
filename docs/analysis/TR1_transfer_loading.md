# TR1 — Transfer sözleşmesi yükleme (S1.23, S1-200 … S1-203)

Analysis only. No product code. Backlog item TR1 from `docs/BED4BOOK_IS_PLANI.md` (Phase 5).
Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § S1.23 (owner decision, 16 Nov 2026).
Branch: `analysis/tr1-transfer-loading`. Base: `claude/clever-thompson-awnwcc`.

Read scope: spec § S1.23 and § S1.5 step 2, then by name the hotel analogue
(`server/contract-routes.ts`, `server/contract-import-routes.ts`, `server/contract-import/*`,
`server/migrations/006_contracts_nationality.sql`, `server/migrations/079_dmc_contract.sql`,
`server/permissions.ts`, `tests/server/contract-excel.test.ts`, `tests/server/f1-permissions.test.ts`).
No repo-wide scan; `docs/CODEMAP.md` does not exist in this repo.

## Step 1 — rule by rule: what exists, what is NOT BUILT

### Spec sentences → reusable symbols

| Spec sentence (§ S1.23) | Existing location: symbol | Verdict |
| --- | --- | --- |
| "Giriş formla ve Excel'le yapılır" | Form path: `server/contract-routes.ts` — `contractRouter`, `POST /api/admin/hotels/:id/contracts` (line 44). Excel path: `server/contract-import-routes.ts` — `POST /api/contracts/import/preview`, `POST /api/contracts/import/:id/confirm`, `GET /api/contracts/imports` | **Pattern reusable, transfer version NOT BUILT.** Both paths are hotel-shaped (`hotelId`, `rooms`, `rate_plans`) |
| "Excel'i sistemin kendi kodu okur" | `server/contract-import/excel-reader.ts` — `zipMember()`, `readExcelPreview()`; `server/contract-import/grid-reader.ts` — `readGridPreview()`, `currencyOf()`, `GridWarning`, entry-size caps | **Reusable as-is.** The reader is sheet/column neutral; it knows nothing about hotels |
| "AI yalnız istisnalarda devreye girer ve kullanıcı onayı ister" | — | **NOT BUILT.** No exception hook in the import pipeline; `readExcelPreview` is deterministic only |
| "hatalı satır yayına çıkmaz" | `server/contract-import/plan.ts` — `planHotel()`, `rowCount()`, `MAX_ROWS_PER_IMPORT`, `MAX_NIGHTS_PER_RANGE`; `grid-reader.ts` `skipped[]` + `GridWarning{sheet,row,code,message}`; confirm writes only inside one transaction | **Reusable mechanics, transfer schema NOT BUILT.** The two-phase "preview returns, confirm writes" contract is exactly what S1-201 asks for |
| "iptal tipi (tam no-show / iptal edilebilir / kısmen iptal edilebilir) ve geçerlilik dönemleri yükleyenin girdiğiyle uygulanır" | Partial: `server/validation.ts` — `validateRatePlanTerms()` (hotel rate plan, requires payment terms); `hotel_contracts.valid_from/valid_to` in `server/migrations/006_contracts_nationality.sql` | **Mostly NOT BUILT.** There is no transfer cancellation type and no contract-level validity window. `cancellation_policy` lives on `contract_rate_plans`, and transfers have no rate plans |
| "DMC transfer yükleyebilir ve pazara açabilir" | `server/marketplace-invariants.ts` — `buyerFacingSupplierName()` (returns `"BED4BOOK"`), `mayChangeOwnMarketplaceMarkup()` | **Reusable.** S1.8 identity masking is already enforced for buyer-facing reads |
| "değişmez pazar ve kimlik gizliliği kuralları geçerlidir (S1.8)" | `server/migrations/011_marketplace_price_chain.sql` — `agencies.marketplace_markup_percent`, `platform_fee_percent` (master-only, sub must be 0) | Reusable, no change needed |
| "Sözleşmesinde Transfer kapsamı olmayan DMC yükleyemez (S1.5)" | `server/migrations/079_dmc_contract.sql` — `dmc_contracts.services text[]` with `services <@ ARRAY['Hotel','Transfer','Flight','Tour']`; `server/permissions.ts` — `MODULES` (includes `"transfer"`), `effectivePermission()`, `effectiveModules()`; `server/migrations/073_permission_engine.sql` — `agencies.contract_services text[]` | **Reusable, but no call site.** `effectivePermission("transfer", …)` is already fail-closed on `contractServices`; no transfer route consults it today |
| "transfer ürünleri (güzergâh, araç tipi, kapasite, fiyat, geçerlilik dönemi) sözleşmeden tanımlanır" | Demo only: `src/readers/impx.js` (upsert keyed `sup, from, to, veh`), `src/readers/xlparse.js` `xTransfer()`, `src/domain/seed.js` `transfers` record `{sup, from, to, veh, price, cur, cxd}` | **NOT BUILT server-side.** No table links a contract to sellable transfers |
| "Paketler (S1.16) transferleri buradan seçer" | `server/migrations/073_permission_engine.sql` — `packages`, `package_modules` | Downstream consumer only; no transfer product rows exist to select |

### Test IDs → testable surface today

| Test ID | Rule | Existing anchor | Status |
| --- | --- | --- | --- |
| S1-200 | Form input; missing required field → 400 and nothing written | `tests/server/contract-excel.test.ts`; the validate-before-write order in `contract-routes.ts` line 44 (`httpError(400, "INVALID_CONTRACT")` then `ownedHotel` then one `withTransaction`) | Anchor exists for hotels; **no transfer twin** |
| S1-201 | Excel: valid rows load, invalid rows listed and not published | `contractImportRouter` preview/confirm split; `plan.ts` `planHotel`; `grid-reader.ts` `skipped[]` | Mechanics exist; **no transfer planner** |
| S1-202 | Cancellation type + validity applied as the loader entered them | `validateRatePlanTerms` (hotel shape), `hotel_contracts.valid_from/valid_to` | **NOT BUILT** for transfers |
| S1-203 | DMC without Transfer scope cannot load; another DMC's transfer → 404 | `permissions.ts` `effectivePermission("transfer", …)`; `tests/server/f1-permissions.test.ts` uses `perm({ contractServices: ["hotel","transfer"] })`; 404-on-foreign-tenant pattern: `ownedHotel(pool, req, HOTEL_SQL, id)` in `server/admin-routes.ts` | Gate and pattern exist; **no transfer call site** |

### Gaps TR1 must close

1. **No transfer contract table.** `hotel_contracts` hangs off `hotel_id` and groups
   `contract_rate_plans`; nothing similar exists for transfers. (migration: TBD by Claude)
2. **No transfer product table.** The sellable unit is (route, vehicle type, capacity, price,
   validity period). The demo's `(sup, from, to, veh)` tuple is the only precedent.
3. **No transfer cancellation type.** Spec names three values; the codebase has hotel
   `cancellation_policy` JSON on rate plans and the demo's `cxd` day count. Neither fits.
4. **No scope-gate call site** and no `TRANSFER_CONTRACT_NOT_FOUND` style 404 for a foreign tenant.
5. **No transfer Excel planner.** `plan.ts` exports `planHotel` only; the reader is reusable but
   the schema mapping is hotel-specific.
6. **No Excel template.** `src/data/demo/hotel-contract-sample.csv` has no transfer equivalent.
7. **AI-on-exception hook (S1.17 F2 principle)** does not exist anywhere in the import pipeline.

### Open questions (QUESTION — no invented rules)

- **QUESTION 1:** One transfer contract per DMC with many route rows, or one contract per route pair?
  This document assumes the first (mirrors `dmc_contracts` = one signed contract per DMC).
- **QUESTION 2:** Reuse `plan.ts` behind a schema switch, or add a sibling transfer planner?
  The reader stays shared either way.
- **QUESTION 3:** Is S1-203's "scope missing" a 403 on the write path and 404 on the read path
  (as written in the hotel code), or 403 on both? Spec only says "yükleyemez" / "404 döner".
- **QUESTION 4:** Are vehicle types a fixed platform list (like the demo's `U.VEH`) or free text
  from the contract? Capacity bounds per vehicle type also need a source.

## Step 2 — proposed data model, routes and pipeline reuse

Design rule: a transfer product has **no nightly inventory and no occupancy**. It is a priced
(route × vehicle type × validity window) tuple with one cancellation type. So the hotel import
pipeline is reused as a **process** — preview first, confirm writes in one transaction, bad rows
never reach the tables — not as a schema. Every new table below is a sketch.
**migration: TBD by Claude.** No M-ID reserved here.

### 2.1 Table `transfer_contracts` — one uploaded transfer contract per DMC

```sql
-- migration: TBD by Claude
CREATE TABLE IF NOT EXISTS transfer_contracts (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id   uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  dmc_contract_id   uuid REFERENCES dmc_contracts(id) ON DELETE RESTRICT,  -- S1.5 scope evidence
  code              text NOT NULL CHECK (code ~ '^[A-Z0-9_-]{1,40}$'),
  name              text NOT NULL,
  currency          char(3) NOT NULL REFERENCES currencies(code),
  valid_from        date,
  valid_to          date,
  cancellation_type text NOT NULL CHECK (cancellation_type IN
                      ('no_show', 'cancellable', 'partially_cancellable')),
  cancellation_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  status            text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','inactive')),
  import_meta       jsonb,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_agency_id, code),
  CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_to >= valid_from)
);
CREATE INDEX IF NOT EXISTS transfer_contracts_owner_idx
  ON transfer_contracts(owner_agency_id, status, created_at DESC);
```

Column notes, mirroring the hotel analogue so Jarvis-4 can copy patterns:

- `currency char(3) REFERENCES currencies(code)` — same shape as `hotel_contracts.currency`;
  `currencies.minor_units` (005) drives `parseMinor()` / `formatMinor()` from `server/pricing.ts`.
  One currency per contract, so a price never mixes currencies inside one file.
- `cancellation_type` — spec names exactly three values (§ S1.23). Contract level because
  "yükleyenin girdiğiyle uygulanır" is one loader decision per upload, matching how the hotel
  confirm body carries one `cancellationPolicy` for every rate plan in the import.
- `cancellation_policy jsonb` — free shape for `partially_cancellable` detail (deadline, penalty).
  Empty object for the other two values. Validation lives in code, not in CHECK constraints.
- `valid_from/valid_to` — optional contract envelope. Products carry their own window; the contract
  envelope only narrows it.
- `dmc_contract_id` — the S1.5 evidence: this transfer contract was loaded under a signed DMC
  contract whose `services` array contains `'Transfer'` (079). Nullable in the sketch so a
  backfill or a system_admin upload is possible; see QUESTION 5.

### 2.2 Table `transfer_products` — the sellable unit

```sql
-- migration: TBD by Claude
CREATE TABLE IF NOT EXISTS transfer_products (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_contract_id uuid NOT NULL REFERENCES transfer_contracts(id) ON DELETE RESTRICT,
  from_point          text NOT NULL CHECK (from_point <> ''),
  to_point            text NOT NULL CHECK (to_point <> ''),
  vehicle_type        text NOT NULL CHECK (vehicle_type <> ''),
  capacity            integer NOT NULL CHECK (capacity BETWEEN 1 AND 100),
  price_minor         bigint  NOT NULL CHECK (price_minor >= 0),
  price_basis         text NOT NULL DEFAULT 'per_vehicle'
                        CHECK (price_basis IN ('per_vehicle','per_person')),
  valid_from          date NOT NULL,
  valid_to            date NOT NULL,
  status              text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','inactive')),
  import_meta         jsonb,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_to >= valid_from),
  UNIQUE (transfer_contract_id, from_point, to_point, vehicle_type, valid_from)
);
CREATE INDEX IF NOT EXISTS transfer_products_lookup_idx
  ON transfer_products(from_point, to_point, vehicle_type) WHERE status = 'active';
```

Column notes:

- `price_minor bigint` + contract currency — the demo stores a decimal `price` in `src/domain/seed.js`
  (`transfers` record) and `src/readers/xlparse.js` `xTransfer()` says "bireysel (araç başı)
  fiyatlar". The server side already prices in integer minor units (`server/pricing.ts`
  `parseMinor`), so `price_minor` + `currencies.minor_units` is the consistent choice.
- `price_basis` — the only reading the demo and spec support is per vehicle ("araç başı"). The column
  exists so a per-person contract does not need a migration later; the default keeps the demo
  semantics. See QUESTION 6.
- `capacity` — spec lists it as a product attribute, not a vehicle-type table. Stored per product so
  a DMC can declare a different capacity than the platform default.
- `UNIQUE (..., valid_from)` allows two seasons for the same route and vehicle. Overlapping windows
  for the same key would collide on `valid_from` only when the start dates match; true overlap needs
  a planner rule: reuse the hotel precedent `OVERLAPPING_PERIOD_LAST_WINS` as a *warning*, or reject
  as an error. See QUESTION 7.
- `import_meta` — copy of `rate_plans.import_meta` (020): `{source, importId, sheet, row}` so an
  operator can trace a published price back to its Excel row.
- No `agency_transfer_sales`-style publication row. S1.8 markup is agency-level
  (`agencies.marketplace_markup_percent`, 011), so publication is `status = 'active'` plus the
  existing buyer-facing guard `server/marketplace-invariants.ts` `buyerFacingSupplierName()`.
  See QUESTION 8.

### 2.3 Import staging: reuse `contract_imports` with a `kind` column

`contract_imports` (020) has no hotel-specific column: `owner_agency_id`, `uploaded_by`,
`file_sha256`, `status`, `preview jsonb`, `result jsonb`. A transfer preview fits in `preview`
unchanged. Two changes are needed, and both are small:

```sql
-- migration: TBD by Claude
ALTER TABLE contract_imports ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'hotel'
  CHECK (kind IN ('hotel','transfer'));
DROP INDEX IF EXISTS contract_imports_confirmed_once;
CREATE UNIQUE INDEX contract_imports_confirmed_once
  ON contract_imports(owner_agency_id, kind, file_sha256) WHERE status = 'confirmed';
```

Why the index must change: today `(owner_agency_id, file_sha256) WHERE status='confirmed'` makes a
workbook single-use per DMC. If transfers keep their own `kind`, the same file stays usable once per
kind and the 409 `DUPLICATE_IMPORT` still protects a genuine re-upload. Without `kind` in the index,
a DMC that uploaded a hotel file could never upload a transfer file with the same name and bytes.

Alternative (QUESTION 9): a separate `transfer_imports` table. It avoids an ALTER on a table used by
the live hotel import, but duplicates uploader/scope/sha logic and forces a second listing endpoint.

### 2.4 Reader and planner: reuse is narrower than step 1 said

Step 1 listed `readGridPreview` as "reusable as-is". It is not. `grid-reader.ts` `parse()` looks for
an `ALLOTMENT` block, `Hotel Name` / `Region` / `Concept` / `Currency` labels and paired date
columns. Only this layer is shareable:

| Layer in `server/contract-import/grid-reader.ts` | Reusable for transfers |
| --- | --- |
| `entries()` zip walk + decompression caps, `parseSheets()` cell map, `decode`, `texts`, `attr` | **Yes, unchanged** (they know nothing about hotels) |
| `asDate()`, `currencyOf()`, `GridWarning` | **Yes** — but `asDate` is module-private today, so it needs `export` |
| `parse()` block/period/room detection, `readGridPreview()` | **No** — hotel template only |

Recommended split (sibling modules, no switch inside `planHotel`):

- `server/contract-import/transfer-reader.ts` → `readTransferGridPreview(file)` returns
  `{ rows: TransferRow[], skipped: {sheet,reason}[], warnings: GridWarning[] }`.
  `TransferRow = { from, to, vehicle, capacity, price, currency, validFrom, validTo, sheet, row }`.
- `server/contract-import/transfer-plan.ts` → `planTransfers(grid)` returns
  `{ contracts: TransferPlan[], errors: PlanIssue[], warnings: PlanIssue[] }` plus
  `transferRowCount()`. Reuse `MAX_ROWS_PER_IMPORT`; the nightly `MAX_NIGHTS_PER_RANGE` does not apply.
- `server/contract-import/excel-reader.ts` `zipMember` also stays shared.

The exact Excel template is not defined in the spec. See QUESTION 10.

### 2.5 Routes (hotel twins, `transfers` prefix)

| New route | Hotel twin to copy | Notes |
| --- | --- | --- |
| `POST /api/admin/transfers/contracts` | `contractRouter` `POST /api/admin/hotels/:id/contracts` | validate body → scope gate → `withTransaction` → `audit` |
| `GET /api/admin/transfers/contracts`, `GET /:id` | `contractRouter` GET handlers | scope by `owner_agency_id` |
| `POST /api/admin/transfers/contracts/:id/products` | new, shape of rate-plan create | one product per call |
| `PATCH /api/admin/transfers/products/:id` | new | `status` / price only |
| `POST /api/transfers/import/preview` | `contractImportRouter` preview | raw body, `MAX_BYTES`, `ownerFor()` |
| `POST /api/transfers/import/:id/confirm` | `contractImportRouter` confirm | row selection by index, one transaction |
| `GET /api/transfers/imports` | `contractImportRouter` imports | filter `kind = 'transfer'` |
| `POST /api/admin/transfers/contracts/:id/publish` | new | `draft → active`; needs the scope gate |

Two helpers are currently local to `contract-import-routes.ts` and must be shared, not copied:
`ownerFor(req, requested)` and `scope(req)`. Move them to `server/transfer-scope.ts` (or export
them) so hotel and transfer imports cannot drift on the platform-wide vs DMC-owner rule.

### 2.6 Guards for S1-203

- **Scope gate:** `effectivePermission("transfer", inputs)` from `server/permissions.ts` already
  returns `false` when `contractServices` lacks `transfer`. **Finding:** `PERMISSION_SQL` reads
  `agencies.contract_services` (added in 073), while the signed contract scope lives in
  `dmc_contracts.services` (079). The two can disagree. Pick one source, or require both, before
  wiring the gate. See QUESTION 11.
- **Foreign tenant → 404:** reuse the shape of `ownedHotel(pool, req, HOTEL_SQL, id)` in
  `server/admin-routes.ts`: a new `ownedTransfer(pool, req, TRANSFER_SQL, id)` where `TRANSFER_SQL`
  joins `transfer_contracts → agencies` and exposes `owner_agency_id`. A row from another DMC then
  fails the same lookup as a missing row, which is exactly S1-203's second half.
- **Write-path 403 vs 404:** the hotel write path answers 404 on a foreign hotel; the spec says only
  "yükleyemez" / "404 döner". QUESTION 3 from step 1 still open.

### 2.7 What this model deliberately does not do

- No nightly inventory, allotment or release-day columns: a transfer is not sold per night.
- No tour contract table: tour loading is an open owner decision (§ S1.23 last sentence).
- No vehicle-type reference table in v1; `vehicle_type` is text per contract. QUESTION 4.
- No price snapshot change: booking snapshots already freeze price, and a published product is read
  through them.

### 2.8 Assumptions marked QUESTION (no invented rules)

Step 1 QUESTIONS 1–4 stay open. Step 2 adds:

- **QUESTION 5:** Must `transfer_contracts.dmc_contract_id` be `NOT NULL`? If a new `dmc_contracts`
  version (v2) is signed, do products keep pointing at the version they were loaded under
  (immutable provenance) or move to the current version?
- **QUESTION 6:** Is `price_basis` always per vehicle? The spec lists "fiyat" without a basis, and
  the demo only has per-vehicle prices. Default `per_vehicle` follows the demo.
- **QUESTION 7:** Overlapping validity windows for the same (route, vehicle): warning with last row
  wins (hotel precedent), or hard error?
- **QUESTION 8:** Is a separate publication row needed for the marketplace (to mirror
  `agency_hotel_sales`), or is `status='active'` enough?
- **QUESTION 9:** Reuse `contract_imports` with `kind`, or a separate `transfer_imports` table?
- **QUESTION 10:** The transfer Excel template: one row per (route, vehicle, window)? Which headers?
  `currencyOf()` accepts TRY/EUR/USD/GBP and `???` for unknown, so a currency column is expected.
- **QUESTION 11:** S1.5 scope source: `agencies.contract_services` (073, wired in `PERMISSION_SQL`)
  or `dmc_contracts.services` (079, the signed contract)? If both, which wins on disagreement?
- **QUESTION 12:** Is cancellation type per contract (as modelled) or per product/route?

## Step 3 — Given/When/Then test spec and build order for Jarvis-4

Analysis only. Nothing below is written. Each block names one gap, the smallest shape that closes it,
and the tests that prove it. **Tests come first**: on today's base every request below answers 404
(no transfer route exists), so the suite fails before the code is written and passes when the gap closes.

**Test files.**

- `tests/server/transfer-excel.test.ts` — unit, no DB. Mirrors `contract-excel.test.ts`: builds a
  workbook in memory with the `member()` helper already in that file, then calls the reader and the
  planner. Same `node:test` + `node:assert/strict` style.
- `tests/server/transfer-contract.integration.test.ts` — HTTP + DB. Mirrors
  `contract-import.integration.test.ts`: same `before/after/beforeEach`, same `call()` helper.
  `TRUNCATE` gains `transfer_contracts, transfer_products, dmc_contracts`. The `World` gains
  `contract_services` and a `dmc_contracts.services` seed per DMC.

Test names follow the existing `S1-0NN <letter> <sentence>` convention (`S1-200 a …` … `S1-203 f …`)
so a name list stays greppable for `tests/ci/ci3-baseline.json`. About 30 names: G1 6, G2 10, G3 6, G4 9.

**Migration note.** Every schema sketch in step 2 needs a migration. Number and M-ID are **TBD by
Claude** — not reserved here. No M-ID is claimed. The seed data the tests need already exists:
`agencies.contract_services` (073) and `dmc_contracts.services` (079).

**Two hazards the tests must pin down, not paper over.**

1. **Case mismatch between the two scope sources.** `agencies.contract_services` stores lowercase
   (`'hotel'`, `'transfer'`, 073); `dmc_contracts.services` stores capitalised (`'Hotel'`,
   `'Transfer'`, 079). A naive `services.includes('transfer')` against 079 is always false, so a
   transfer-only DMC would be wrongly refused. The gate must normalise case on both sides, and each
   test seeds each table in its own spelling.
2. **Preview does write one row.** The hotel preview already inserts into `contract_imports`. So
   "preview writes nothing" means "nothing sellable": after a preview, `transfer_contracts` and
   `transfer_products` are empty. The `contract_imports` row is expected and is not a leak.

### G1 — S1-200: form entry, 400 on a missing field, nothing written

**NOT BUILT.** No transfer route exists on base.

Build:
1. Pure `validateTransferContract(body)` in `server/validation.ts`, sibling of `validateRatePlanTerms`:
   returns `false` and fills `{field: code}`. Rules from the spec only — `code`, `name`, `currency`
   (an active row in `currencies`), `cancellationType ∈ {no_show, cancellable,
   partially_cancellable}`, at least one product; each product needs `from`, `to`, `vehicleType`,
   `capacity` (1..100), `priceMinor ≥ 0`, `validFrom ≤ validTo`.
2. `POST /api/admin/transfers/contracts`: validate first, then the scope gate (G4), then one
   `withTransaction` that inserts the contract and every product. A validation failure must be thrown
   before any `INSERT`, so "nothing written" holds by construction, not by rollback alone.
3. `audit(…, "transfer_contract.created", …)` inside the same transaction, with the product count.

```
Given DMC A with Transfer scope and a master_agency token of A
 When it posts /api/admin/transfers/contracts with code, name, currency EUR,
      cancellationType "no_show" and two products
 Then 201, exactly one transfer_contracts row status draft and exactly two transfer_products rows
  And one audit row action transfer_contract.created in the same transaction
Given the same request with "currency" removed
 Then 400 INVALID_TRANSFER_CONTRACT with fields.currency
  And count(transfer_contracts) and count(transfer_products) are both unchanged
Given cancellationType "flexible" (not one of the three spec values)
 Then 400 and nothing written
Given the second product has capacity 0
 Then 400 and neither the contract row nor the first product exists
Given (owner_agency_id, code) already exists
 Then 409 TRANSFER_CONTRACT_DUPLICATE and no product rows from this request
Given validFrom 2027-05-01 and validTo 2027-04-01
 Then 400 and nothing written
```

### G2 — S1-201: Excel import, valid rows load, invalid rows listed and not published

**NOT BUILT.** The reader and planner are hotel-shaped (step 2.4).

Build:
1. `server/contract-import/transfer-reader.ts` — `readTransferGridPreview(file)` returning
   `{ rows, skipped, warnings }`. Share the zip walk (`entries`, `parseSheets`, `texts`, `attr`) by
   exporting it from `grid-reader.ts`; do not fork the decompression caps.
2. `server/contract-import/transfer-plan.ts` — `planTransfers(rows)` returning contracts with
   products plus `errors` and `warnings`, and `transferRowCount()`. Reuse `MAX_ROWS_PER_IMPORT`.
   `MAX_NIGHTS_PER_RANGE` (`plan.ts:6`, 731) is a nightly rule and must not be applied to a transfer.
3. `POST /api/transfers/import/preview` and `POST /api/transfers/import/:id/confirm`, twins of
   `contractImportRouter`, filtered by `kind = 'transfer'`. `ownerFor()` and `scope()` move to a shared
   module (step 2.5) so the two pipelines cannot drift.

```
Given a workbook with 3 valid route rows and 1 row whose "to" is empty
 When the DMC posts it to /api/transfers/import/preview
 Then 201 with importId, sha256, three planned products
  And skipped[] holds {sheet, row, code, message} for the bad row
  And transfer_contracts and transfer_products are still empty
Given every planned index is selected
 When the DMC posts /api/transfers/import/:id/confirm with a valid cancellationType
 Then 200 and exactly three transfer_products rows
  And no product exists for the invalid row's (from_point, to_point, vehicle_type)
Given the same import is confirmed again
 Then 409 ALREADY_CONFIRMED and no extra rows
Given the same bytes are uploaded again after a confirmed import
 Then 409 DUPLICATE_IMPORT with importId
  And the same bytes uploaded as a hotel import answer 201
      (the kind column keeps the two pipelines independent — step 2.3)
Given the upload is not a zip
 Then 422 INVALID_XLSX and nothing written
Given no bytes at all
 Then 400 FILE_REQUIRED
Given the workbook has no transfer sheet
 Then 422 NO_TRANSFERS_FOUND and the skipped list says why
Given a plan above MAX_ROWS_PER_IMPORT (300 000)
 Then 413 TOO_MANY_ROWS
Given the confirm insert hits a unique-key clash on the second product
 Then the whole confirm rolls back: zero products from this import, status still preview
Given the same bytes are previewed twice
 Then both previews are identical (the reader is deterministic; no AI on this path)
```

### G3 — S1-202: cancellation type and validity applied as the loader entered them

**NOT BUILT.** There is no transfer cancellation column and no product validity window on the server.

Build:
1. The confirm body carries `cancellationType` and an optional `cancellationPolicy` object. Validate
   with the same pure helper as G1; store verbatim in `transfer_contracts` (step 2.1).
2. Product `valid_from`/`valid_to` come from the accepted row, never from the contract envelope and
   never from `now()`.

```
Given cancellationType "no_show" and no policy body
 When the confirm succeeds
 Then the contract's cancellation_type is "no_show" and cancellation_policy is '{}'
Given cancellationType "partially_cancellable" with {deadlineHours: 48, penaltyPercent: 50}
 Then cancellation_policy equals that object exactly — no default filled in, no rounding
Given a row with validFrom 2026-12-01 and validTo 2026-12-31
 Then transfer_products.valid_from/valid_to equal those dates and nothing widens them
Given two rows for the same (from, to, vehicle) with different windows
 Then two product rows exist, one is not overwritten
Given the confirm body has no cancellationType
 Then 400 INVALID_TRANSFER_TERMS with fields.cancellationType and nothing written
Given the same contract is re-imported with a different cancellationType
 Then the assertion follows QUESTION 12 (new version vs in-place update) — TBD(Q12), not written yet
```

### G4 — S1-203: no Transfer scope → refused; another DMC's transfer → 404

**PARTIAL, no call site.** `effectivePermission("transfer", …)` already returns false when
`contractServices` lacks `transfer` (`server/permissions.ts:24`) and
`tests/server/f1-permissions.test.ts:8` already seeds `["hotel","transfer"]`. No transfer route calls
it. The 404 pattern is `ownedHotel()` in `server/admin-routes.ts`.

Build:
1. One helper `transferScope(req)` (or `assertTransferScope`) that reads **one** decided source
   (QUESTION 11), normalises case, and throws `403 TRANSFER_SCOPE_MISSING`. Called from every write
   route: form create, preview, confirm, publish. Not from reads of already-published data.
2. `ownedTransfer(pool, req, TRANSFER_SQL, id)` shaped like `ownedHotel`: a foreign row fails the
   same lookup as a missing row. Use it on GET/PATCH/publish and on the confirm import lookup.

```
Given DMC A whose scope has hotel but not transfer (both sources agree)
 When a master_agency token of A posts a transfer contract, a preview, a confirm or a publish
 Then 403 TRANSFER_SCOPE_MISSING and every table is unchanged
Given a DMC whose scope has transfer in both sources
 Then the same four calls pass the gate and answer as G1–G3 describe
Given the two sources disagree (transfer in one, not the other)
 Then the result is the QUESTION 11 decision — TBD(Q11), one test after the answer
Given DMC B and a contract that belongs to DMC A
 When a master_agency token of B calls GET, PATCH or publish /api/admin/transfers/contracts/:id_A
 Then 404 TRANSFER_CONTRACT_NOT_FOUND, never 403, and no row changes
Given B posts confirm with A's import id
 Then 404 IMPORT_NOT_FOUND
Given a sub_agency token of A
 Then 403 on all transfer write routes (they stay `managers`-only, like the hotel twins)
Given a system_admin token of the platform
 When it calls a transfer route without ownerAgencyId
 Then 400 OWNER_AGENCY_REQUIRED
Given the same token with ownerAgencyId pointing at a sub-agency
 Then 400 OWNER_AGENCY_REQUIRED
Given the same token with ownerAgencyId = DMC A
 Then the call succeeds and the rows are owned by A
```

### Build order for Jarvis-4

| Order | Gap | Why here |
| --- | --- | --- |
| 1 | Migration (Claude's number): `transfer_contracts`, `transfer_products`, `contract_imports.kind` + re-index | Every later step writes there; a schema smoke test proves the three-value CHECK and the unique keys |
| 2 | `validateTransferContract` + S1-200 a–f | Pure function, no route, no DB; closes the "400 and nothing written" rule at its source |
| 3 | `transfer-reader` + `transfer-plan` + S1-201 a, e, f | Pure too; proves bad rows never enter a plan before any route exists |
| 4 | `transferScope()` + S1-203 a | Pure permission inputs; the route wiring then becomes one line |
| 5 | `ownedTransfer()` + form routes POST/GET + S1-200 g, S1-203 b–f | First DB-write step, after the pure rules are green |
| 6 | Preview/confirm routes + S1-201 b–l, S1-202 | Reuses step 3's planner; the two-phase contract is where rollback is proven |
| 7 | Publish route `draft → active` + scope re-check | Last write route; only then does a product become buyer-visible |
| 8 | Demo parity in `src/` (Turkish labels, bed4book logo, AI icon only) | Demo lane only; after the server shape stops moving |

Each step ends with `node tools/build.js` and the two named test files. Steps 2–4 need no database,
so they still run when `DATABASE_URL` is absent; steps 5–7 skip without it, as
`contract-import.integration.test.ts` already does.

### What this spec deliberately does not assert

These assertions would invent a rule. They stay unwritten until the question is answered.

| Question | Assertion blocked |
| --- | --- |
| Q1 contract granularity | whether one upload may create several contracts |
| Q2 planner reuse | nothing — the sibling planner is chosen in step 2.4 |
| Q3 403 vs 404 split | whether a scope failure on a read path is 403 or 404 |
| Q4 vehicle types | whether an unknown vehicle string is a warning or an error |
| Q5 `dmc_contract_id` | whether the column is NOT NULL and whether v2 contracts re-point products |
| Q6 `price_basis` | whether a per-person price is accepted |
| Q7 overlapping windows | warning + last-row-wins, or hard error |
| Q8 publication | whether `status = 'active'` is enough or a sales row is needed |
| Q9 import table | `contract_imports.kind` vs a separate `transfer_imports` table (G2's duplicate-import test is written for `kind`) |
| Q10 Excel template | the exact headers, and therefore the reader's column detection |
| Q11 scope source | the disagreeing-sources case in S1-203 |
| Q12 cancellation granularity | re-import behaviour in S1-202 |

## Verification of this step

Docs only: one markdown file. `docs/` is not compiled by `tools/build.js` and no test reads this file,
so the build and test gates are unaffected. `node` is still not installed in this WSL (same limitation
as step 1), so `node tools/build.js` could not be re-run; the branch diff touches no executable file.
