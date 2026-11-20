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

## Step 2 — proposed data model (pending)

## Step 3 — Given/When/Then test spec and build order (pending)
