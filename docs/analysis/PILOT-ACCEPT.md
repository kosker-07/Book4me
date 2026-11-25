# PILOT-ACCEPT — V1 pilot acceptance script

Base: `claude/clever-thompson-awnwcc` @ `867d71c` (2026-11-25). Docs-only.
Dataset: `docs/analysis/PILOT_DATA_V1.md` (PR #755, branch `docs/pilot-data-v1`).
Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` — §S1.3 (line 45), §S1.4 (66),
§S1.5 (76), §S1.6 (89), §S1.8 (104), §S1.10 (123), §S1.11 (129), §S1.12 (135), §S1.22 (255),
§S1.24 (296).

Purpose: the pilot DMC and the owner run this list on staging and mark each scenario PASS or FAIL.
It is a checklist, not a test plan: every scenario names the existing automated test that already
proves the behaviour where one exists, and says "no test" where none does.

## 1. How to run

1. Staging login page and dataset are prepared by the operator; the pilot dataset is loaded from
   `PILOT_DATA_V1.md` §5 (7 logins, 6 hotels, 10 bookings).
2. Use two browsers (or one normal + one private window) so a DMC and a sub-agency session can be
   open at the same time. Tenant-isolation scenarios need both.
3. Record for each scenario: verdict, booking number or document number, HTTP status where the
   scenario names one, screenshot, and the UTC time of the run.
4. Verdict values: **PASS**, **PARTIAL** (works with a named gap), **FAIL**, **BLOCKED** (feature
   not built at this base).
5. API checks are optional but they are the fastest way to prove "the other tenant sees 404". The
   routes named below are the ones on the base branch.

## 2. Roles and logins (from PILOT-DATA §5.7)

| Label | Login | Role |
| --- | --- | --- |
| OP | `pilot.operator@demo.bed4book.test` | `system_admin` |
| BO | `pilot.ops@demo.bed4book.test` | `back_office` |
| DMCA | `admin@aegean.demo.bed4book.test` | `master_agency` (DMC Aegean) |
| DMCL | `admin@levant.demo.bed4book.test` | `master_agency` (DMC Levant) |
| A1..A3 | `a1..a3@aegean.demo.bed4book.test` | `sub_agency` |
| L1..L3 | `l1..l3@levant.demo.bed4book.test` | `sub_agency` |

## 3. Scenario index

| # | Area | Role | Spec IDs | ID-tagged automated test | Status at base |
| --- | --- | --- | --- | --- | --- |
| S01 | Contract and rate loading | DMCA | S1-021 | no (behaviour tests only) | runnable |
| S02 | Allotment | DMCA, A1 | S1-021, S1-112 | no | runnable |
| S03 | SPO | DMCA, A1 | S1-021, S1-022 | `special-offers.integration.test.ts` | runnable |
| S04 | Stop-sale | DMCA, A1 | S1-021 | no | runnable |
| S05 | Search with filters | A1 | S1-211, S1-213, S1-214 | `booking.integration.test.ts` etc. | filter panel BLOCKED |
| S06 | Booking | A1 | S1-112, S1-211, S1-213 | `booking.integration.test.ts` | runnable |
| S07 | Voucher | A1, L1 | S1-004, S1-072 | no (`v1-flows` A2/A3) | runnable |
| S08 | Cancellation | A1, DMCA, BO | S1-112, S1-113 | `booking.integration.test.ts` | runnable |
| S09 | Onboarding (DMC + sub) | OP, DMCA | S1-040..047 | `dmc-*.integration.test.ts` | runnable |
| S10 | Credit chain | A2, DMCA | S1-030..035 | `dmc-credit.integration.test.ts` | runnable |
| S11 | Ledger | OP, DMCA | S1-094, S1-103 | no (behaviour tests only) | runnable |
| S12 | Payment schedule | OP | S1-102 | no (unit test only) | BLOCKED (no route/UI) |
| S13 | Proforma | A1, BO | S1-071, S1-072 | `j24-proforma-issuer.integration.test.ts` | runnable |
| S14 | Permissions | OP, DMCA, A1 | S1-010, S1-011, S1-052, S1-053 | `f1-permissions`, `f2-package-matrix` | runnable |
| S15 | Tenant isolation | A1, L1 | S1-002, S1-003, S1-023 | `tenant-404-admin-j16c` | PARTIAL (see S15) |
| S16 | 2FA | OP, DMCA | S1-122 | no (`f4-totp`) | runnable |
| S17 | Audit | OP, DMCA, A1 | S1-063, S1-124 | `f7-support-mode` (S1-063) | runnable |
| S18 | ATLAS read + propose | OP | S1-191..194, S1-174 | no | PARTIAL (see S18) |

## 4. Scenarios

### S01 — Contract and rate loading
- **Role:** DMCA.
- **Start data:** PILOT-DATA §5.4 — `Pilot Hotel Antalya 1`, `Pilot Hotel Bodrum 1`,
  `Pilot Hotel Istanbul 1`, two rooms each (`Standard`, `Family`), `BB-FLEX` + `HB-FLEX` on
  Standard and `BB-FLEX` on Family, one active `hotel_contracts` row per hotel
  (`PC-<hotel>-2027`), 18 rate plans in total across the 6 hotels.
- **Steps:**
  1. Log in as DMCA, open **My Products**, open `Pilot Hotel Antalya 1`. Confirm 2 rooms and 2-3
     rate plans, and that the contract `PC-Antalya-1-2027` is active with validity 2027-01-01..12-31.
  2. Import a contract file with one good row and one row missing a mandatory field:
     `POST /api/contracts/import/preview`, then `POST /api/contracts/import/:id/confirm`.
  3. Log in as DMCL and search for `Pilot Hotel Antalya 1`.
- **Expected:** The import reports the bad row and publishes nothing from it (HTTP 400 on a
  malformed preview, no partial write). The contract and its rate plans are visible to DMCA only;
  DMCL sees the hotel as absent (404 on direct access, absent from lists).
- **Spec:** §S1.3 My Products (S1-021), §S1.5 scope, §S1.23 load principle.
- **Automated coverage:** `tests/server/contract-import.integration.test.ts`,
  `contract-import-plan.test.ts`, `contract-excel.test.ts`,
  `hotel-room-rate-inventory.test.ts` (T01-T18 covers hotel, room, rate plan and inventory
  verification over HTTP). No test carries the S1-021 ID for the import path.

### S02 — Allotment
- **Role:** DMCA (setup), A1 (consume).
- **Start data:** `inventory_daily` for 180 nights from 2027-01-01, `allotment=5`, EUR 80 (Standard
  BB) to 140 (Family HB), plus the ten bookings in PILOT-DATA §5.6.
- **Steps:**
  1. DMCA opens the rate plan calendar (`PUT /api/admin/rate-plans/:id/calendar`), sets allotment
     to 5 on a chosen week, and confirms the row in **My Products**.
  2. A1 searches that week: the hotel is in the results; the week outside the inventory window is
     not.
  3. A1 saves a **draft** booking, then submits it; repeat the submit.
  4. DMCA tries to set allotment below the quantity already reserved.
- **Expected:** The draft consumes no allotment. The first submit decrements it once; the second
  submit returns 409 and does not decrement again. A reduction below `reserved` is refused. A
  cancellation returns the night exactly once.
- **Spec:** §S1.3 (S1-021), §S1.11 booking screen (S1-112), §S1.24 stay rules.
- **Automated coverage:** `tests/server/v1-flows.integration.test.ts` B1/B2/C2/C3,
  `hotel-inventory-verification.integration.test.ts`, `hotel-room-rate-inventory.test.ts`. No
  clause-ID-tagged test.

### S03 — SPO (special offer)
- **Role:** DMCA (setup), A1 (observe).
- **Start data:** PILOT-DATA §5.5 — one `special_offers` row (`early_booking`, `pct=10`,
  `min_nights=5`) on Standard of one hotel per DMC; one booking (L1, row 7) that used it.
- **Steps:**
  1. DMCA opens the hotel's special offers (`POST /api/admin/hotels/:id/special-offers`) and reads
     back the 10% / 5-night rule.
  2. A1 searches 5+ nights for that hotel and compares the price with a 3-night search.
  3. DMCL searches the same hotel.
- **Expected:** The 10% reduction appears only when the stay meets `min_nights`. The other DMC's
  offer and price are not visible.
- **Spec:** §S1.3 (S1-021 ownership, S1-022 sub-agency isolation).
- **Automated coverage:** `tests/server/special-offers.integration.test.ts` (carries S1-021 and
  S1-022), `tests/server/p5-t4-combination-recompute.integration.test.ts` (S1-021).

### S04 — Stop-sale
- **Role:** DMCA (setup), A1 (observe).
- **Start data:** PILOT-DATA §5.5 — `HB-FLEX` with `active=false` on one hotel per DMC. There is
  no `hotel_stop_sales` table at base; stop-sale is the rate plan `active` flag written by
  `server/admin-routes.ts:319`.
- **Steps:**
  1. DMCA opens the rate plan and switches it off (`PATCH /api/admin/rate-plans/:id`).
  2. A1 searches; then DMCA switches it back on and A1 searches again.
  3. Open an existing booking that used the plan.
- **Expected:** The plan disappears from search results on the next search and returns when
  re-activated. Existing bookings stay readable and unchanged. The change is in the audit log.
- **Spec:** §S1.3 (S1-021). No dedicated clause ID exists for stop-sale.
- **Automated coverage:** `tests/server/v1-flows.integration.test.ts` C3 (deactivating a
  publication, rate plan or hotel removes it from search), `hotel-inventory-verification`,
  `audit-coverage.integration.test.ts` (references `stop_sale`).

### S05 — Search with filters
- **Role:** A1.
- **Start data:** 18 publications (3 hotels x 3 sub-agencies per DMC), markup 10%, static EUR
  prices, one SPO per DMC.
- **Steps:**
  1. `POST /api/agency/searches` with `checkIn`, `checkOut`, `rooms`, `adults`, `children`,
     `childAges`, `nationalities[]` (one nationality per family member).
  2. Repeat with 6 rooms; repeat with a 22-night stay; repeat with a 5-year-old child.
  3. Apply the result filters in the UI: price range, board, stars, free cancellation.
- **Expected:** Results list every published hotel for the stay, each card with price and quote
  button. 6 rooms is rejected (400). A stay beyond 21 nights is rejected unless the hotel contract
  allows it. The child price follows the contract age bands. Filters narrow the list without a new
  server search.
- **Spec:** §S1.24 (S1-211 max 5 rooms, S1-213 21-night default, S1-214 child bands, S1-215 first
  results in 3-5 s, S1-210 residence vs nationality).
- **Automated coverage:** `booking.integration.test.ts:452` (S1-211),
  `occupancy-booking.integration.test.ts:84` (S1-213), `occupancy-pricing.test.ts:30` and
  `child-age-bands.integration.test.ts` (S1-214), `tests/e2e/packages-search.e2e.mjs` (S1-160).
  **Blocked part:** the filter panel is PR #730 and is not on base; there are no `filter.*` /
  `sort.*` i18n keys either (see `I18N_R2_strings.md`). Run step 3 only after #730 merges.
  S1-210, S1-212 and S1-215 have no test.

### S06 — Booking
- **Role:** A1.
- **Start data:** A1 credit limit 200; a stay of 2 nights on Standard BB (total under the limit).
- **Steps:**
  1. Search, pick an offer, open the booking form. Fill all nine lead-guest fields, occupancy and
     the other-guest list; submit with an `Idempotency-Key` header and the signed `quoteId`.
  2. Repeat the same POST with the same key.
  3. Wait 31 minutes after a search and book the stale quote.
  4. Save the same stay as a draft instead of submitting.
- **Expected:** 201 with a booking number and status `pending` (in limit). The repeated POST
  returns the same booking, not a second one. The stale quote returns 409 `QUOTE_EXPIRED` and
  creates nothing. The draft has status `draft`, holds no stock, and can be submitted later.
- **Spec:** §S1.11 booking screen (S1-112), §S1.24 (S1-211, S1-213).
- **Automated coverage:** `tests/server/booking.integration.test.ts` (S1-211, 664 lines: create,
  idempotency, draft, submit, cancel, inventory return), `occupancy-booking.integration.test.ts`,
  `v1-flows` A2/B1/B2.

### S07 — Voucher
- **Role:** A1 (Turkish `document_language`), L1 (English).
- **Start data:** one booking per DMC in status `pending` (then approved by BO), and one approved
  booking in each.
- **Steps:**
  1. As A1, request the voucher for a `pending` booking.
  2. As BO, approve it (`POST /api/backoffice/bookings/:id/status` with `approved`), then request
     the voucher again.
  3. Repeat with L1 for the English version.
  4. As A1, request a voucher for an L1 booking by ID.
- **Expected:** Step 1 returns 409 `VOUCHER_REQUIRES_APPROVED_BOOKING`. Step 2 returns a PDF that
  names BED4BOOK as seller, shows the booking number and the guest, in the agency's
  `document_language`. Step 4 returns 404 with the same body as a missing booking.
- **Spec:** §S1.1 (S1-004 seller and brand), §S1.8 (S1-072 document language).
- **Automated coverage:** `v1-flows.integration.test.ts` A2 (PDF voucher with correct fields), A3
  (other agency 404, other master 404, pending 409), `document-language.integration.test.ts`,
  `logo-integration.test.ts`.

### S08 — Cancellation
- **Role:** A1, DMCA, BO.
- **Start data:** PILOT-DATA §5.6 — A1 has an `approved`, a `pending` and a `cancelled` booking
  (#1-#3); L3 has a cancelled booking with a penalty policy (#9) and a draft (#10); L2 has an
  `awaiting_credit_approval` booking (#8).
- **Steps:**
  1. As A1, request the cancellation quote (`GET /api/bookings/:id/cancel-quote`) for the pending
     booking. Note `freeUntilDays`, `penaltyType`, `deadline`, `fee`.
  2. Cancel the pending booking (`POST /api/agency/bookings/:id/cancel`), then search the dates
     again.
  3. Try to cancel the **approved** booking as A1, then as DMCA, then as BO.
  4. Read the DMC ledger after the BO cancellation.
- **Expected:** The quote returns the fee and deadline from the rate plan's policy. The pending
  cancellation returns 200 and returns the night exactly once. A1 cannot cancel an approved
  booking (404); DMCA has no cancel right at all (404); BO can cancel it. The approved
  cancellation posts mirror reversals and every balance returns to zero.
- **Spec:** §S1.11 (S1-112 single booking screen incl. cancellation and history; S1-113 penalty
  waiver as a user-scoped intervention right). S4-034 does not exist: the S4 list runs
  S4-001..S4-024, S4-026..S4-029, S4-048, so cancellation-fee text belongs to §S1.11, not S4.
- **Automated coverage:** `booking.integration.test.ts` tests 11, 11b ("a sub-agency cannot cancel
  its own approved booking"), 12 (inventory returned exactly once), and test 08 (a master agency
  has no cancel right); `cancel-penalty.integration.test.ts`; `v1-flows` B2;
  `finance-ledger.integration.test.ts` F4.

### S09 — DMC and sub-agency onboarding
- **Role:** OP (DMC), DMCA (sub-agency).
- **Start data:** fresh DMC `Pilot DMC Test` with no contract, and one new sub-agency under DMCA.
  PILOT-DATA §5.2/§5.3 describe the already-approved pair used by the other scenarios.
- **Steps:**
  1. OP creates the DMC (`POST /api/admin/agencies` or `POST /api/operator/dmcs`) and tries to log
     in as its admin before any approval: the panel must be closed.
  2. OP creates contract version 1 and signs (`POST /api/operator/dmcs/:id/contracts/:version/sign`).
     The DMC admin signs in its own language (`POST /api/dmc/contracts/:version/sign`) with the
     acceptance checkbox.
  3. Upload the four documents. Reject one **with a reason**, re-upload it, approve all four
     (`POST /api/operator/dmcs/:id/documents/:docId/approve|reject`).
  4. Approve the DMC (`POST /api/operator/dmcs/:id/approve`) and log in again: the panel opens with
     only the contracted services.
  5. As DMCA create a sub-agency (`POST /api/dmc/subagencies`) and repeat steps 2-4 from the
     parent side.
  6. Suspend the DMC (`POST /api/admin/agencies/:id/suspend`) and open a sub-agency login.
- **Expected:** No panel opens before two signatures + four approved documents + admin approval.
  A rejected document needs a reason and blocks the gate until re-uploaded. After approval the
  panel opens; a service outside the contract is not reachable. Suspension closes the DMC and all
  child accounts.
- **Spec:** §S1.5 steps 1-8 (S1-040..S1-047).
- **Automated coverage:** `dmc-onboarding.integration.test.ts` (S1-040), `dmc-contract` (S1-041,
  S1-047), `dmc-signatures` (S1-042), `dmc-documents` (S1-043), `dmc-admin-gate` (S1-044, S1-046),
  `subagency-onboarding.integration.test.ts` (S1-046), `tests/e2e/dmc-contract-sign.e2e.mjs`,
  `dmc-i18n.e2e.mjs`.

### S10 — Credit chain
- **Role:** A2 (limit 120, one booking over), DMCA.
- **Start data:** PILOT-DATA §5.3/§5.6 — A2 limit 120 with bookings 4 (`awaiting_credit_approval`)
  and 5 (`rejected`).
- **Steps:**
  1. As A2, book a stay that exceeds the remaining limit.
  2. Read the booking status, the allotment row and the ledger.
  3. As DMCA, open the approval queue (`GET /api/dmc/credit-approvals`), approve the request.
  4. Repeat the approve call; then repeat steps 1-3 for the reject path.
- **Expected:** The over-limit request lands in `awaiting_credit_approval`, holds no stock, and
  creates no ledger row. DMC approval moves it to `pending` and records the actor and the
  FX snapshot. A second approve is refused (idempotent). Rejection leaves every balance at zero.
- **Spec:** §S1.4 (S1-030..S1-035).
- **Automated coverage:** `dmc-credit.integration.test.ts` (S1-033, S1-034), plus the
  over-limit cases in `booking.integration.test.ts` and `v1-flows`. S1-030, S1-031 and S1-035 have
  no ID-tagged test.

### S11 — Ledger
- **Role:** OP, DMCA.
- **Start data:** the approved bookings in PILOT-DATA §5.6 (A1 row 1, L1 rows 6-7).
- **Steps:**
  1. As OP open `GET /api/finance/ledger` and `GET /api/finance/balances`; find the lines for the
     A1 booking (sale, platform revenue, agency balance).
  2. As DMCA open the same screens: only its own book and its own sub-agencies' lines.
  3. Try to edit or delete a ledger line (there is no route; confirm the UI offers none).
  4. Cancel an approved booking as BO and re-read the ledger.
- **Expected:** The DMC sees only its own book. It is append-only: no update or delete path
  exists, and every entry balances. The cancellation adds reversal lines; balances return to zero.
- **Spec:** §S1.9 finance (S1-094), §S1.10 ledger and approval (S1-103), §S1.3 DMC scope (S1-023).
- **Automated coverage:** `finance-ledger.integration.test.ts` F1-F5 (F3 append-only and balance,
  F4 cancellation reversals), `finance-tenant.integration.test.ts`.

### S12 — Payment schedule
- **Role:** OP (finance).
- **Start data:** a booking with a known check-out date, e.g. 2027-03-10.
- **Steps:**
  1. Compute the expected date: the first Friday two weeks after check-out
     (`server/payment-schedule.ts` `firstFridayTwoWeeksAfter`).
  2. Look for the date on the booking screen, the DMC finance screen and the reports.
- **Expected:** The schedule is visible on the DMC payment screen and matches the computed date.
- **Spec:** §S1.10 (S1-102).
- **Automated coverage:** `tests/server/payment-schedule.test.ts` (unit only).
  **Blocked at base:** `firstFridayTwoWeeksAfter` is not called from any route or from `web/`
  (grep finds only the module itself). S1-102 is NOT pilot-ready; treat as FAIL until a route or
  screen surfaces it.

### S13 — Proforma
- **Role:** A1, BO.
- **Start data:** A1 pending booking and approved booking, Turkish `document_language`; L1 with
  English.
- **Steps:**
  1. As A1 request the proforma for the pending booking (`GET /api/agency/bookings/:id/proforma`).
     Repeat the call.
  2. Request it for the approved booking; request it for a draft booking.
  3. As BO reissue the proforma (`POST /api/backoffice/bookings/:id/proforma/reissue`).
  4. Compare the L1 proforma language with the A1 one.
- **Expected:** First call issues version 1 with a per-year number `PF-YYYY-000001`; the repeat
  returns the stored document unchanged; the approved booking is allowed; the draft is refused.
  The reissue creates version 2 and keeps version 1. Seller is BED4BOOK; language follows the
  agency `document_language`.
- **Spec:** §S1.1 (S1-004), §S1.8 (S1-071 proforma seller, S1-072 document language).
- **Automated coverage:** `j24-proforma-issuer.integration.test.ts` (S1-071),
  `gl4-proforma-issuer-config.integration.test.ts`, `document-language.integration.test.ts`.

### S14 — Permissions
- **Role:** OP, DMCA, A1.
- **Start data:** `Pilot Hotel Package` with the hotel module only; `contract_services={hotel}`.
- **Steps:**
  1. Compare the three menus: operator departments, DMC menu, sub-agency menu.
  2. As OP switch a module off in the package (`POST /api/admin/packages/:id/modules`) while DMCA is
     logged in; DMCA reloads and opens the module.
  3. As A1, open an operator screen and a DMC screen by URL.
  4. As DMCA, open a DMC screen outside its contract (e.g. flight).
- **Expected:** Each menu shows only its permitted entries. The module removal takes effect in the
  existing session, without re-login. Foreign screens are refused (403/404, no partial render).
- **Spec:** §S1.2 (S1-010, S1-011), §S1.6 (S1-052, S1-053), §S1.3 (S1-020).
- **Automated coverage:** `f1-permissions.test.ts` (S1-011, S1-052, S1-053),
  `f2-package-matrix.integration.test.ts` (S1-013, S1-050, S1-051, S1-053),
  `s1-011-013-module-gate.integration.test.ts`, `tests/e2e/department-menu.e2e.mjs` (S1-010,
  S1-020).

### S15 — Tenant isolation
- **Role:** A1 vs L1, DMCA vs DMCL.
- **Start data:** the two DMC tenant sets in PILOT-DATA §5.
- **Steps:**
  1. As A1, open an L1 booking, voucher, proforma and hotel by ID.
  2. As A1, list bookings, run the global search (`GET /api/search`) and download the sales CSV.
  3. As DMCA, repeat 1-2 for L1 records.
  4. Compare the 404 bodies and check the error text for any leaked name or ID.
- **Expected:** Every foreign ID returns the same HTTP 404 and the same body as a non-existent ID.
  Lists, search and CSV contain only the caller's tenant. No supplier or DMC identity leaks
  (§S1.8).
- **Spec:** §S1.1 (S1-001..S1-005), §S1.3 (S1-023).
- **Automated coverage:** `tenant-404-sweep.integration.test.ts`,
  `tenant-404-booking.integration.test.ts`, `tenant-404-admin-j16c.integration.test.ts`,
  `agency-hierarchy.integration.test.ts`, `finance-tenant.integration.test.ts`.
  **Gap:** `tests/server/tenant-404-route-inventory.md` lists 45 route rows; 40 are still marked
  "Pending PG execution" (5 are covered: 2 booking-sweep rows and 3 PG tests). The pilot run is the
  first manual pass over the other 40.

### S16 — 2FA
- **Role:** OP, DMCA.
- **Start data:** fresh logins, no TOTP secret.
- **Steps:**
  1. Log in as OP. Confirm the forced enrolment screen (`POST /api/auth/2fa/enrol`) and finish with
     `POST /api/auth/2fa/verify`.
  2. Log out and back in: `POST /api/auth/login` returns a challenge, `POST /api/auth/2fa/challenge`
     accepts the code; a wrong code is refused.
  3. Use a recovery code (`POST /api/auth/2fa/recover`).
  4. Log in as A1 and confirm no TOTP challenge (sub-agency users are not in the forced set).
- **Expected:** Operator and DMC admin cannot finish login without TOTP. A wrong code does not
  create a session. A recovery code works once. Sub-agency login is unchanged.
- **Spec:** §S1.12 (S1-122).
- **Automated coverage:** `f4-totp.integration.test.ts`, `tests/e2e/admin-login.e2e.mjs`.

### S17 — Audit
- **Role:** OP, DMCA, A1.
- **Start data:** act first — approve a booking, sign a contract, toggle a package module, cancel a
  booking — then read the audit.
- **Steps:**
  1. As OP read `GET /api/admin/audit`; as DMCA `GET /api/dmc/audit`; as A1 `GET /api/agency/audit`.
  2. Compare the three views for the same booking status change.
  3. Open a support session on the DMC as OP, then read the DMCA audit.
- **Expected:** Each panel sees only its own scope. The DMC audit does not show the support session
  or the operator identity (§S1.7). Every status change, signature, document decision and module
  toggle has an entry with actor and time.
- **Spec:** §S1.12 (S1-124), §S1.7 (S1-063).
- **Automated coverage:** `f6-audit.integration.test.ts`, `f7-support-mode.integration.test.ts`
  (S1-063), `audit-coverage.integration.test.ts`.

### S18 — ATLAS read + propose
- **Role:** OP.
- **Start data:** one approved booking, one DMC with a balance.
- **Steps:**
  1. Open the ATLAS panel from the booking screen and ask a read question.
  2. Ask for a record-changing action (for example, cancel or re-price the booking).
  3. Read the proposal in `GET /api/ai/approvals`; approve it, then ask again and reject it.
  4. Log in as DMCA and open the AI panel.
- **Expected:** The answer links to the source records. A record-changing action shows a preview
  and stays pending until approve/reject; nothing changes before approval. The conversation is
  private to the user. DMCA gets 404 from `/api/ai/assistant/ask` (operator-only at base) and sees
  no ATLAS panel.
- **Spec:** §S1.22 (S1-191 context, S1-192 scope, S1-193 preview/approve, S1-194 source links),
  §S1.20 (S1-174 approval, S1-175 audit).
- **Automated coverage:** `tests/e2e/ai-approval-gate.e2e.mjs`, `atlas-header.e2e.mjs`,
  `ai-center-grid.e2e.mjs`, `tests/server/ai-owner.integration.test.ts`,
  `ai-center.integration.test.ts`. No ID-tagged test for S1-191..194 or S1-174/175.

## 5. No-test list

Clauses the pilot proves manually only. Each becomes a task if the pilot passes but the clause has
no automated home:

| Clause | What it is | Why no test |
| --- | --- | --- |
| S1-001 | panel scope matrix | only covered indirectly by `f1-permissions`; no ID tag |
| S1-004 | voucher/proforma BED4BOOK seller | asserted inside `v1-flows` A2, not tagged |
| S1-005 | API/file/notification isolation | partial: tenant-404 covers route reads only |
| S1-012 | guide assignment and tour voucher gate | no guide code at base (V1 excludes tours) |
| S1-021 | My Products ownership | tagged only in the SPO path |
| S1-030 | operator to DMC limit | `dmc-credit` covers 033/034 only |
| S1-031 | DMC to sub-agency limit | manual only |
| S1-032 | manual approval on excess | manual only |
| S1-035 | FX and concurrency | manual only |
| S1-045 | post-approval contract update | no test |
| S1-061 | DMC e-mail isolation | no test (S1.7 domain work) |
| S1-062 | credit contract text | docs-only change, no runtime test |
| S1-090..092 | transfer, tour and supplier e-mail | out of V1 |
| S1-102 | payment schedule | unit test exists, no route or screen |
| S1-170..177 | personal assistant rules | panel is operator-only at base |
| S1-191..194 | ATLAS context, scope, preview, sources | e2e smoke only, no ID tag |
| S1-210 | residence vs nationality | no test |
| S1-212 | 15:00 check-in rule | no test |
| S1-215 | first results in 3-5 s | nightly perf only, no assertion in the suite |
| S1-121 | masking in lists and exports | no test at base (see `S1-SEC-GAP.md`) |
| S1-125 | PITR and restore drill | runbook only (`infra/runbooks/backup-restore.md`) |

## 6. Defects that shape the script

1. **A sub-agency cannot cancel its own approved booking.** `server/app.ts:1114` allows
   cancellation from `draft`, `awaiting_credit_approval`, `pending` only, and
   `booking.integration.test.ts` test 11b asserts that. The pilot must send approved cancellations
   to Back Office. If the pilot wants sub-agency self-service cancellation, that is a spec change,
   not a bug.
2. **The search filter panel does not exist at base.** S05 step 3 is blocked on PR #730. Filters
   today are the server-side stay inputs only.
3. **The payment schedule is computed but never shown.** `server/payment-schedule.ts` has no
   caller. S12 is FAIL until a route or screen exists.
4. **40 of 45 tenant-404 route rows are untested.** The manual pass in S15 is the acceptance
   evidence, not a formality.
5. **ATLAS is operator-only.** `web/app.js:452` sets `showAtlas = role === "system_admin"` and
   `/api/ai/assistant/ask` returns 404 for DMC and sub-agency roles. A DMC pilot user has no AI
   panel; S18 is an operator check only.
