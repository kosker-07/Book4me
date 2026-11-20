# HOTEL-FLOW-E2E — acceptance checklist for "the existing hotel flow is done"

Analysis only. No product code, no migration. Task issue **#266** (`task:jarvis-l2`), owner order v2 §1.
Lane `analysis/hotel-flow-e2e`. Base `claude/clever-thompson-awnwcc` (head `049f1e5` at writing).

One table, one row per user-visible step of the hotel flow, in the owner's order:

1. DMC onboarding gates (O5 / O6) — rows 1-4
2. Product load (S1-020/021, P5) — rows 5-10
3. Search (S1-110, SR1 S1-210..215, perf target) — rows 11-18
4. Booking screen (S1-111..113) — step 2
5. Payment deadline + auto-cancel (Phase 6) — step 2
6. Finance chain (C2b → C3 → C4) — step 2

Columns:

| Column | Meaning |
| --- | --- |
| **Step** | The user-visible step, in the order a user meets it |
| **Spec ID** | Test ID from `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` |
| **Existing test** | `file:test name` of the nearest test, or **MISSING** |
| **Status** | **BUILT** / **PARTIAL** / **MISSING** in `server/` (the shipped product) |
| **Merged PR / open PR / task issue** | Where the work lives |
| **Web E2E** | Does a Playwright spec cover it **in the `web` CI job** (`.github/workflows/bed4book-web-ui.yml`)? |

Sources are **referenced, not duplicated**: `docs/analysis/O5_admin_gate.md` (#216-era, merged),
`docs/analysis/S1_11_reservations.md` (#208, merged), `docs/analysis/P5_hotel_product.md` (merged),
`docs/analysis/C2_credit_chain.md` (merged), `docs/analysis/O6_subagency_onboarding.md` (PR #263, open),
`docs/analysis/C3_C4_payments.md` (PR #261, open). Gap numbers (`O5-G…`, `P5-G…`, `S1.11` rows) point
into those docs; this checklist adds only the spec → test → PR/task → E2E join.

## Step 1 — DMC onboarding → search

| # | Step | Spec ID | Existing test (`file:test name`) | Status | Merged PR / open PR / task issue | Web E2E |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Operator opens a DMC; four documents + two signatures gate the panel | S1-040, S1-043 | `tests/server/dmc-onboarding.integration.test.ts:79` "S1-040 a DMC whose gates are incomplete is refused with DMC_PANEL_CLOSED, and the database refuses to open it" | PARTIAL — document gate written by O4 (PR #137), no `documents_approved` writer in base | merged: #137 open (tests only), O5 gaps O5-G2 | no |
| 2 | Final operator **admin approval** opens the panel (`admin_approved` → `panel_open`) | S1-044 | **MISSING** (no test named S1-044; no route writes the column) | MISSING — column `076_dmc_onboarding.sql:19` exists, no writer, no approve route | task: #206 (blocked, queue:jarvis-l), analysis O5 (merged) | no |
| 3 | One-click suspend closes the DMC panel; re-open does not bypass gates | S1-046 | `tests/server/v1-flows.integration.test.ts:301` (session revocation only) | PARTIAL — `agencies.active` works, no reason/audit, does not touch `panel_open` | task: #205 (queue:jarvis-d), #206 | no |
| 4 | DMC → sub-agency onboarding: parent signature, sub signature, four documents, parent admin approval, scope ⊂ parent, parent closed ⇒ sub closed | S1-047a..i | `tests/server/dmc-isolation.integration.test.ts:35` "D1 GET: foreign tenant and nonexistent UUID have identical status and response body" (creation/isolation only) | MISSING for a-e (onboarding chain), BUILT for h-i (kind + parent binding) | analysis PR #263 (open), tasks: #267 (O6-1 fail-closed gate, in-progress) | no |
| 5 | Upload a hotel contract workbook; rooms, rate plans, nightly prices, allotment land in the DB | S1-020, S1-021 | `tests/server/contract-import-plan.test.ts:13` "X1 Crystal workbook: 13 hotels, first period of DE LUXE land view becomes nightly rows at the double room price" | BUILT (import + review + commit) | merged: contract import (base), `tests/server/contract-import.integration.test.ts` | no |
| 6 | Combination price: nightly price for the guest mix (adults + child ages) | S1-021 | `tests/server/occupancy-pricing.test.ts:16` "O2 a room is priced only for an occupancy the contract prices; never a guess from the double price" | BUILT — `occupancy_prices` + `priceForOccupancy` | merged (base), P5 row 4 | no |
| 7 | SPO / early booking windows (sale window per product) | S1-021 | **MISSING** (demo only: `src/updates/u002h-contracts-ui.js:21` "SPO / özel teklif") | MISSING in `server/` | analysis P5-G1 (merged), no task issue | no |
| 8 | Date × room stop-sale (hotel stays open, selected nights closed) | S1-021 | `tests/server/hotel-inventory-verification.integration.test.ts:374` "T08 stop-sale: deactivate rate plan blocks new bookings, existing keep lifecycle" (whole-plan only) | PARTIAL — plan-level `active` only, no per-night stop | task: #264 (P5-T3, queue:jarvis-d) | no |
| 9 | Bulk re-price of combination prices by a coefficient when the base price moves | S1-021 | **MISSING** | MISSING — calendar PUT writes only what it receives | analysis P5-G3 (merged), no task issue | no |
| 10 | Location database (region/city mapping) and "market from the file" | S1-020, S1-021 | **MISSING** (`region` stored as free text only) | MISSING | analysis P5-G4/G5, task: #265 (P5 Q4-Q6, queue:jarvis-4) | no |
| 11 | Global search API over bookings, tenant + role scoped | S1-110a..c | `tests/server/global-search.integration.test.ts:85` "S1-110a a DMC's search returns only its own bookings" | BUILT (backend) — `server/workspace-routes.ts:/api/search` | merged (base) | no |
| 12 | Global search **box** in the header calls that API | S1-110 | **MISSING** (no UI test; `web/header.js` submit is `preventDefault()` only) | MISSING (frontend) | PR #252 (open, wire header search), PR #262 (open, package-style search bar) | no |
| 13 | Package search screen with the five-tab compact layout | S1-160 | `tests/e2e/packages-search.e2e.mjs` (S1-160a..d), `tests/e2e/compact-five-tabs.e2e.mjs` | BUILT | merged | **yes** — both specs run in the `web` job |
| 14 | Residence country stored separately from nationality; nationality rule still decides the contract | S1-210 | **MISSING** (no `residence` column; UI select `web/app.js:1231` "İkamet ülkesi" is not persisted) | MISSING | no analysis doc, no task issue | no |
| 15 | Sixth room refused (max 5 rooms per search) | S1-211 | **MISSING** — `server/validation.ts:7` `MAX_ROOMS = 10` | MISSING (limit is 10, spec says 5) | no task issue | no |
| 16 | Check-in 15:00 rule with previous-night exception | S1-212 | **MISSING** — only UI copy `web/app.js:1075` "Giriş saati 15:00" | MISSING (text only, no rule) | no task issue | no |
| 17 | 21-night default limit, contract exception | S1-213 | **MISSING** — `server/validation.ts:7` `MAX_NIGHTS = 60` | PARTIAL (hard 60, no 21-night default, no contract exception) | no task issue | no |
| 18 | Child price from the contract age bands | S1-214 | `tests/server/occupancy-pricing.test.ts:8` "O1 occupancy keys from real price lists parse to adults, children and age ranges" | BUILT — `agesFit` / `priceForOccupancy` | merged (base) | no |
| 19 | First results within target (perf gate) | S1-215 | `.github/workflows/bed4book-v1-server.yml:132` "Basic performance smoke test (search p95 must stay under 500 ms)" | PARTIAL — 500 ms p95 in CI, spec target is 3-5 s end-to-end for first results; no browser measurement | PR #217 (open, `perf/search-p95`) | no |

### Row notes (evidence only, one line each)

- Rows 2-4: the gate state machine is `dmc_onboarding` (`076_dmc_onboarding.sql`), enforced per request by
  `server/http.ts:authenticate` → 403 `DMC_PANEL_CLOSED`. No writer for `admin_approved`/`panel_open`
  exists, so "gates complete → panel open" can only be reached by a raw `UPDATE` (O5 finding 2,
  `dmc-onboarding.integration.test.ts:97`). This is the single biggest hole in the onboarding half.
- Row 4: `docs/analysis/O6_subagency_onboarding.md` (PR #263) maps S1-047a..i to "NOT BUILT" except the
  schema-level h/i. Task #267 covers only O6-1 (fail-closed parent gate); the signature/document half of
  the sub-agency chain has no task yet.
- Row 8: T08 proves plan-level stop-sale. Night-level stop exists only in the demo (`src/domain/product.js`
  `PD.stopAdd`, `h.stops[]`), so the shipped product cannot close one Saturday.
- Row 12: the search API has zero production callers. `tests/e2e/packages-search.e2e.mjs` exercises the
  **package** search screen (S1.16), not the booking global search, so S1-110's UI path has no E2E.
- Row 14: `residence` appears once in the product (`web/app.js:1231`, a `selectBox` label). No migration,
  no route field, no test. `bookings_guests` carries `nationality` only (`002_v1_product_rules.sql`).
- Row 15: `MAX_ROOMS = 10` (`server/validation.ts:7`, error text `INTEGER_1_TO_10`). The spec caps a
  search at 5 rooms, so the API accepts a query the brand promise says no.
- Row 17: `MAX_NIGHTS = 60`. The 21-night default and the contract exception are printed in UI copy
  (`web/app.js:1075`) and nowhere enforced.
- Row 19: the CI gate measures API p95 (500 ms) on one PostgreSQL. Nothing measures "first results on
  screen" in the browser, and PR #217 (`perf/search-p95`) is still open.

### Step 1 summary

- Onboarding: 4 rows, 0 BUILT end to end. The panel-open gate has no code; the sub-agency chain is
  analysis-only.
- Product load: 6 rows, 2 BUILT (import, occupancy pricing), 1 PARTIAL (plan-level stop-sale),
  3 MISSING (SPO/EB, bulk re-price, location/market).
- Search: 9 rows, 3 BUILT (API, package screen, child bands), 1 MISSING frontend (header search box),
  5 MISSING or PARTIAL rules (residence, 5-room cap, 15:00, 21 nights, browser perf).
- Web E2E in the `web` job covers **one** hotel-flow step end to end: the package search screen (row 13).

Step 2 adds rows 20+ (booking screen, payment deadline, finance chain), the MISSING list without a task
issue, and one proposed Playwright happy path.
