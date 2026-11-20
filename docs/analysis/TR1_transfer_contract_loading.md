# TR1 — Transfer sözleşmesi yükleme (S1.23, S1-200 … S1-203)

Analysis only. No product code. Backlog item TR1 from `docs/BED4BOOK_IS_PLANI.md`
(line 42: "Excel ve formdan transfer sözleşmesi yükleme, hatalı satır yayına çıkmaz; transfer
sözleşmesi yoksa/geçersizse o DMC transfer satamaz").
Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.23 (lines 287-294).
Branch: `analysis/tr1-transfer-loading`. Base: `claude/clever-thompson-awnwcc` @ `df17a0e`.

## Step 1 — source inventory and reuse map

Read scope: spec §S1.23 and §S1.5 step 2, `docs/CODEMAP.md`, then only the files the task
names. No repo-wide scan.

### Spec requirements (S1.23)

| # | Requirement (paraphrase) | Test ID |
| --- | --- | --- |
| a | Transfer contract is entered by form or by Excel | S1-200 |
| b | Excel is parsed by our own code; AI only on exceptions, with user confirmation; an invalid row never reaches publication (same principle as the hotel and flight loader, S1.17 F2) | S1-200 |
| c | Form: missing required field → 400 and nothing is written | S1-201 |
| d | Excel: valid rows load, invalid rows are listed and not published | S1-202 |
| e | Cancellation type and validity window apply per the loader | S1-201 / S1-202 |
| f | A DMC whose signed contract does not include Transfer cannot load a transfer contract | S1-203 |
| g | A transfer contract of another DMC behaves like a missing one: 404 | S1-203 |

### What already exists — reusable by concern

| Concern | Location | Symbol / shape | Reuse verdict |
| --- | --- | --- | --- |
| Service scope on the signed contract | `server/migrations/079_dmc_contract.sql` | `dmc_contracts.services text[]` CHECK `<@ ARRAY['Hotel','Transfer','Flight','Tour']` | **Reuse directly.** `'Transfer'` is already an allowed value; no migration needed for the scope gate |
| Second, denormalised scope copy | `server/migrations/073_permission_engine.sql` | `agencies.contract_services text[]` (lowercase module names) | Reuse as the fast gate (`'transfer'`), but treat `dmc_contracts.services` as source of truth |
| Effective permission | `server/permissions.ts` | `MODULES`, `effectivePermission`, `effectiveModules`, `fromRow` | **Reuse directly.** Module `"transfer"` already exists; `fromRow` returns `false` for `transfer` when `in_contract` is false, so (f) needs no new predicate |
| Existing transfer scope test | `tests/server/f1-permissions.test.ts` | `perm({ contractServices: ["hotel","transfer"] })` | Reuse the fixture style for S1-203 |
| Contract validation → 400, nothing written | `server/contract-routes.ts` line 44 | `POST /api/admin/hotels/:id/contracts`: validates the whole body first, then `ownedHotel`, then a single `withTransaction` insert | **Pattern to copy** for S1-201: validate before any write, one transaction |
| Field-level 400 payload | `server/contract-routes.ts` (rate-plan move route) | `throw httpError(400, "VALIDATION_FAILED", { fields })` | Reuse the `{ fields }` shape so the form can highlight inputs |
| Error code vocabulary | `server/http.ts` | `httpError`, `authenticate`, `roles`, `uuidParam` | Reuse. Add `TRANSFER_CONTRACT_NOT_FOUND` (404) rather than a bespoke handler |
| Audit trail | `server/http.ts` | `audit(client, actor, agencyId, "contract.created", "contract", id, { after })` | Reuse; event names `transfer_contract.created` / `.updated` |
| Excel reading (untrusted input hardening) | `server/contract-import/grid-reader.ts` | `entries()` (zip-bomb caps `MAX_ENTRY_BYTES`/`MAX_TOTAL_BYTES`), `parseSheets()`, `GridWarning` | **Reuse the reader, not the schema.** It yields `Map<row, Map<col, string>>` per sheet; a transfer sheet maps onto it unchanged |
| Preview → confirm (nothing published on preview) | `server/contract-import/plan.ts` + `server/contract-import-routes.ts` | plan is computed and returned; only confirm writes, inside one transaction | **Reuse the two-phase contract** for S1-202: preview returns `valid[]` + `invalid[]` |
| Invalid-row reporting | `server/contract-import/grid-reader.ts` | `GridWarning { sheet, row, code, message }`, `skipped[]` | Reuse verbatim; row numbers already come from the sheet |
| Optional PDF side-channel | `server/contract-import/pdf-reader.ts` | extracted text per sheet, attached to the grid | Out of scope for TR1; note only |
| Mandatory cancellation / payment terms | `server/validation.ts` | `validateRatePlanTerms(cancellationPolicy, paymentTerms, errors)` | **Partial reuse.** Transfer needs the same three-way rule (free-cancel window, non-refundable, partial) but must not require a payment-terms field; factor a `validateTransferTerms` beside it |
| Cancellation type storage | `hotel_contracts` / `rate_plans` (006) | `cancellation_policy` JSON on rate plans | Not reusable as-is: transfers have no rate plan. Needs a contract-level column |
| Date/currency guards | `server/validation.ts`, `server/reference.ts` | `isCalendarDate`, `UUID_RE`, `isCountryCode`; currency active check via `currencies WHERE code = $1 AND active` | Reuse directly |
| Tenant isolation on load | `server/admin-routes.ts` | `ownedHotel(pool, req, SQL, id)` — the `*_SQL` join yields `owner_agency_id` | **Pattern to copy** as `ownedTransferContract`, same "not yours ⇒ 404" behaviour for (g) |
| Buyer-facing supplier masking | `server/marketplace-invariants.ts` | `buyerFacingSupplierName()` returns `"BED4BOOK"`, `mayChangeOwnMarketplaceMarkup` | Reuse; transfer contracts must not leak the DMC name to sub-agencies |
| Demo (offline) importer | `src/readers/impx.js` line 72 | upsert key `(sup, from, to, veh)` → updates `price`/`cur` | Demo analogue only. Keyed on vehicle class, so it cannot express the S1.23 validity window or cancellation type |
| Demo transfer parser | `src/readers/xlparse.js` | `xTransfer()` → `{ ap, zones, pmin, pmax, price, cur, ret, one, on }` | Demo only. Produces PAX-band group prices, not per-vehicle contracts; unusable server-side |
| Demo transfer record | `src/domain/seed.js` line 66 | `transfers: { id, sup, tid, from, to, veh, price, cur, cxd, toIl, country }` | No `valid_from`/`valid_to`, no terms — the demo lane would need the same fields |
| Demo sale path | `src/domain/search.js` | `SR.trList`, `SR.trPts`, `SR.transfers` (filters by `PR.supOK(sup,"t",ag)` and `U.VEH[veh] >= pax`) | Demo only; confirms the runtime filter, not the contract gate |

### Gaps — what TR1 has to add

1. **No storage for a transfer contract.** `hotel_contracts` hangs off `hotel_id` and groups
   `rate_plans`; there is no `transfer_contracts` table and no route under `/api/admin/transfer*`.
   A new table needs: `id, dmc_agency_id (owner), code, name, currency, valid_from, valid_to,
   cancellation_type, cancellation_days, status, created_by`, `UNIQUE (dmc_agency_id, code)`.
2. **No transfer product model.** Nothing links a loaded contract to the sellable routes.
   The demo's identity tuple `(sup, from, to, veh)` is the only precedent; a `transfer_routes`
   (or `transfer_prices`) table keyed `(contract_id, from_point, to_point, vehicle_class,
   pax_min, pax_max)` covers both the demo and the loader.
3. **No 404-on-foreign-tenant path** for a transfer contract, and no `TRANSFER_CONTRACT_NOT_FOUND`
   code in the vocabulary.
4. **No scope gate call site.** The transfer load routes must call `effectivePermission("transfer", …)`
   (or `fromRow`) before touching the body; today only the hotel/flight paths do.
5. **No preview/confirm pair for transfers.** `contract-import-routes.ts` is hotel-shaped
   (`hotels[]`, `rooms[]`, `rate_plans[]`), so the planner must be parameterised or a
   `transfer-import/plan.ts` added. The reader (`grid-reader.ts`) is already neutral.
6. **No Excel template for transfers.** The hotel sample lives at
   `src/data/demo/hotel-contract-sample.csv`; `src/data/demo/` has no transfer sample.
7. **Cancellation semantics exist in two shapes** — `rate_plans.cancellation_policy` (JSON) and
   the demo `cxd` day count — and neither is a contract-level transfer rule. Pick one and
   document it before coding.

### Open questions for the TECH LEAD

- Q1: Is a transfer contract per DMC (one signed contract, many routes) or per route pair?
  This analysis assumes **per DMC with route rows**, matching `dmc_contracts`.
- Q2: Should the Excel loader reuse `server/contract-import/plan.ts` behind a flag, or get a sibling
  `server/transfer-import/plan.ts`? The reader is shared either way.
- Q3: Does (f) require an explicit 403 for "contract signed but Transfer not in scope", or is the
  existing "module not visible" fallback enough? S1-203 reads like a 403 on load, 404 on read.

## Step 2 — test spec (pending)
