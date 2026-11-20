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

## Step 3 — Given/When/Then test spec and build order (pending)
