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

## Next steps

- **Step 2** — proposed data model (tables/columns, no SQL file), existing tables touched, and implementable slices FL1a, FL1b, … (each one product task, ≤ 1 migration).
- **Step 3** — Given/When/Then test spec for every ID above (server integration + web e2e where UI is named), and the final QUESTION list.
- **Step 4** — self-check that every spec ID appears exactly once.
