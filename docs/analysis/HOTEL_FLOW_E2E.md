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

Test links were collected with `grep -n '^test('` over `tests/` (the Graphify `graphify_tests_for` tool is
not available in this local session). Sources are **referenced, not duplicated**: `docs/analysis/O5_admin_gate.md` (#216-era, merged),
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

## Step 2 — booking screen → payment → finance chain

| # | Step | Spec ID | Existing test (`file:test name`) | Status | Merged PR / open PR / task issue | Web E2E |
| --- | --- | --- | --- | --- | --- | --- |
| 20 | Open a booking (or any screen) by a shareable URL and land on it after sign-in | S1-111 | `tests/e2e/deep-link.e2e.mjs` "S1-110-DL1 opens a shareable Reservations link" (+ DL2-DL4) | BUILT — `web/app.js:572` `go(route, "pushState", id)`; **corrects** `S1_11_reservations.md` row 5 ("not built") | merged (base), PR #208 doc is stale on this row | **no** — spec exists, not wired into the `web` job |
| 21 | Booking screen: guests, service, price, contract/payment line | S1-112 | `tests/server/booking-history.integration.test.ts:84` "S1-112a back-office booking detail history merges status changes and interventions in time order" (backend detail payload) | BUILT (backend `server/app.ts:bookingDetail`, UI `web/app.js:bookingDetail`) | merged (base) | no |
| 22 | Same screen: payment section (paid/collected/outstanding for this booking) | S1-112 | **MISSING** | PARTIAL — price snapshot only; ledger rows are read per booking only by `server/finance-routes.ts` | none | no |
| 23 | Same screen: cancel with a reason and a fee/penalty shown | S1-112 | `tests/server/tenant-404-booking.integration.test.ts:85` (cancel route tenant check only) | PARTIAL — cancel exists, no reason, no fee preview, no link to reversing ledger rows | none | no |
| 24 | Same screen: documents (voucher, proforma, supplier documents) | S1-112 | `tests/server/v1-flows.integration.test.ts:108` "A2 acceptance: booking → Back Office queue → approval → BED4BOOK PDF voucher with the right content" | PARTIAL — voucher + proforma only, no `booking_documents` collection | merged (base) | no |
| 25 | Same screen: notes (editable, with history) | S1-112 | **MISSING** (`bookings.operation_note` is set once at creation) | PARTIAL — single scalar column, not editable from the screen | task: #259 (S1-112 G10 booking notes), G10 gap | no |
| 26 | Same screen: history timeline visible in the UI | S1-112 | `tests/server/booking-history.integration.test.ts:124` "S1-112b agency booking detail history carries no supplier identity and no foreign audit rows" | PARTIAL — backend returns `b.history`, **no `web/` file reads `.history`** | none | no |
| 27 | Take over / correct price / waive penalty / change supplier, each behind a per-user grant | S1-113 | `tests/server/booking-intervention.integration.test.ts:92` "S1-113a back-office user without intervention permission is refused on all four actions" | BUILT enforcement, **no grant-management route** (table written by fixtures only) | task: #254 (grant/revoke route + UI + tests) | no |
| 28 | My Work, saved filters/reports | S1-111 | **MISSING** | MISSING — no route, table or UI | none | no |
| 29 | Clickable dashboard: drill-down, CSV, period comparison | S1-114 | `web/reports.js:17` "CSV indir" (exports exist), R4 doc gaps G1-G7 | PARTIAL — CSV works, drill-down and period comparison per R4 | merged (base) + `docs/analysis/R4_dashboard_csv.md` | `tests/ui-flow.js --finance-only` (not this screen) |
| 30 | Payment deadline on the booking + automatic cancellation when it passes | Phase 6 | **MISSING** (no `auto-cancel`, `payment_deadline` or `hold expires` symbol in `server/`) | MISSING | task: #247 (ANALYSIS Phase 6, jarvis-4, in-progress) — do not duplicate | no |
| 31 | Payment-due reminder e-mails to the agency (before and on the due day) | S1-102 (adjacent) | `tests/server/booking-reminders.integration.test.ts:63` "R5 two reminders are planned once; the early one is sent to the agency's users with a read link, via the DMC as tenant" | BUILT — `server/booking-reminders.ts`, due date derived from `rate_plan.payment_terms` | merged (base) | no |
| 32 | DMC payment schedule: default = first Friday on/after check-out + 14 days, persisted, contract override | S1-102 | `tests/server/payment-schedule.test.ts:5` "S1-102a default DMC payment date is the first Friday on/after check-out +14 days" | PARTIAL — arithmetic BUILT, no persisted due date on the booking, no contract override | analysis PR #261 (open), C3 row S-a..S-c | no |
| 33 | Operator sets the DMC credit limit; two-level approval; limit bypasses nothing | S1-030, S1-103 | `tests/server/dmc-credit.integration.test.ts:96` "C1 over the credit limit: booking waits for DMC approval and holds no stock; under the limit it is pending" | PARTIAL — `credit_limit_eur` (`030_credit_limit_approval.sql:5`) and booking gate BUILT | PR #233 (open, C2b operator credit S1-030) | no |
| 34 | Collections, single invoice, prepayment, balance blocking, DMC payouts | S1-094 | `tests/server/finance-ledger.integration.test.ts` (ledger invariants only) | MISSING for the flows; ledger primitives BUILT | analysis PR #261 (open, C3/C4), no task issue | no |
| 35 | Payment approvals, banks/statements, receivable ageing + e-mail reminders, commission invoice + set-off | S1-094, S1-103 (S1-095..S1-101) | **MISSING** | MISSING | analysis PR #269 (open, C5/C6), Q14 open (commission revenue double-count) | no |

### Row notes (evidence only)

- Row 20 is the one place where this checklist **contradicts** an earlier doc: `S1_11_reservations.md`
  row 5 says deep links do not exist, but `web/app.js:572` pushes routes and `tests/e2e/deep-link.e2e.mjs`
  covers DL1-DL4. The doc should be corrected in a follow-up, not here (this issue is hotel flow).
- Row 22 and 26 are the same root cause: `bookingDetail` returns payment and history data, and
  `web/app.js:bookingDetail` (L791-926) renders neither. Both are "one screen renders three of its seven
  sections".
- Row 23: the cancel trigger posts reversing ledger entries (`050_finance_ledger.sql:106-108`), so money
  already follows the cancellation. Only the reason and the fee preview are missing.
- Rows 30-35 are the finance half. C3/C4 analysis (PR #261) and C5/C6 (PR #269) already carry the gap
  numbers and Given/When/Then; this table only fixes their position in the hotel happy path.

## Missing list (no task issue yet)

Only items with **no** open task/queue issue are listed. Everything else has an owner.

| # | Missing item | Spec | Proposed owner lane |
| --- | --- | --- | --- |
| M1 | `admin_approved` + `panel_open` writer and approve route (S1-044) | S1-044 | jarvis-l (#206 is the blocked sibling, not this) |
| M2 | Sub-agency onboarding chain beyond O6-1: parent signature, sub signature, document reuse, parent approval | S1-047b..f | jarvis-l after #267 |
| M3 | Night-level stop-sale (date × room), keeping the hotel open | S1-021 | #264 covers it — listed for completeness, not missing |
| M4 | Bulk re-price of combination prices by coefficient | S1-021 | unassigned |
| M5 | Location DB (region/city mapping) + market from contract file | S1-020 | #265 is analysis Q4-Q6, build unassigned |
| M6 | Header search box wired to `/api/search` | S1-110 | #252 covers it |
| M7 | `residence` country stored separately from nationality | S1-210 | unassigned |
| M8 | 5-room cap (currently 10) | S1-211 | unassigned, small |
| M9 | Check-in 15:00 rule with previous-night exception | S1-212 | unassigned, small |
| M10 | 21-night default + contract exception (currently hard 60) | S1-213 | unassigned, small |
| M11 | Browser-side first-results performance measurement | S1-215 | #217 covers API p95 only |
| M12 | Booking-screen payment section (rows 22) | S1-112 | unassigned |
| M13 | Cancel reason + fee preview on screen (row 23) | S1-112 | unassigned |
| M14 | Booking history rendered in the UI (row 26) | S1-112 | unassigned |
| M15 | My Work + saved filters (row 28) | S1-111 | unassigned |
| M16 | Wire `deep-link.e2e.mjs`, `hotel-inventory.e2e.mjs`, `ai-approval-gate.e2e.mjs`, `department-menu.e2e.mjs` into the `web` job | — | unassigned, CI-only change |

Small, cheap, high-signal items: M8, M9, M10 (each a validation constant plus one test).

## Proposed single web E2E happy path (for the owner to approve)

One Playwright spec `tests/e2e/hotel-flow.e2e.mjs`, added to the `web` job. No code here, only the scenario.

```gherkin
Feature: hotel flow, onboarding to cancellation, in one browser run

  Background:
    Given the e2e database is seeded
    And DMC "Demo Travel" exists with both signatures and four approved documents
    And an operator account, a sub-agency account and a Back Office account

  Scenario: operator opens the DMC and loads a hotel
    Given the operator is signed in
    When the operator opens Demo Travel in the onboarding list
    Then the DMC panel is reachable
    When the operator uploads "tests/fixtures/contract-mini.xlsx"
    Then the hotel appears with one rate plan and nightly prices on the review screen
    And the import is committed without errors

  Scenario: sub-agency finds the hotel and prices it
    Given the sub-agency is signed in
    When the sub-agency searches for the hotel city
    Then the hotel appears in the result list
    When the sub-agency opens it for two adults and a child aged 7
    Then the price shown equals the contract price for that occupancy
    And the child line uses the contract age band

  Scenario: booking screen shows what the agent must see
    Given the sub-agency picks the first free night
    When the sub-agency creates the booking
    Then the booking screen shows guests, service, price and the payment line
    And the payment line shows amount, currency and payment terms
    When the same booking is opened by its deep link in a second browser context
    Then the same booking screen is shown

  Scenario: cancel and history
    Given the booking is still cancellable
    When the sub-agency cancels it with a reason
    Then the status shows cancelled and the reason is visible
    And the history timeline lists the cancellation with actor and time

  Scenario: interventions need a grant
    Given the Back Office user is signed in
    When the user opens the booking and tries "price correction"
    Then the action is refused with INTERVENTION_PERMISSION_REQUIRED
    When an operator grants "price correction" to that user
    And the user performs the correction
    Then the correction is accepted and the history shows actor and before/after
```

What passes today: the import and pricing scenarios, the booking screen (except the payment section),
cancel (except the reason), history (backend only, not rendered), and intervention enforcement. What needs
a fixture shortcut until it is built: the DMC panel must be opened with a raw `UPDATE` (row 2 has no
code), and the grant must be written by fixture (row 27 has no route). Both shortcuts disappear when M1,
M2 and #254 land.

## Whole-flow summary

| Stage | Rows | BUILT | PARTIAL | MISSING | In `web` E2E |
| --- | --- | --- | --- | --- | --- |
| Onboarding (O5/O6) | 4 | 0 | 2 | 2 | 0 |
| Product load | 6 | 2 | 1 | 3 | 0 |
| Search | 9 | 3 | 2 | 4 | 1 |
| Booking screen | 10 | 3 | 6 | 1 | 0 (1 spec unwired) |
| Payment + finance | 6 | 1 | 2 | 3 | 0 |
| **Total** | **35** | **9** | **13** | **13** | **1** |

Reading: one in four steps is finished end to end. The flow is blocked first by the onboarding gate code
(rows 2-4), then by the six small search rules, then by the UI half of the booking screen. The finance
chain is analysed but not built, and its C6 slice waits on lead answer Q14.
