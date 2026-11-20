# S1.4 + S1.10 — Commercial terms and finance gaps (S1-100 … S1-103, S1-030 … S1-035)

Analysis only. No product code. Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`
§ S1.4 "Kredi zinciri ve rezervasyon onayı" and § S1.10 "Ticari oranlar ve ödeme koşulları".
Branch: `analysis/S1_4_S1_10_commercial_terms`. Base: `claude/clever-thompson-awnwcc`.
Format follows `docs/analysis/O5_admin_gate.md`.

**Overlap note (read this first).** § S1.4 is already analysed end to end in
`docs/analysis/C2_credit_chain.md` (backlog item C2): its table covers S1-030 … S1-035 and its
gaps G1 … G6 cover the operator→DMC limit, the DMC→sub limit, over-limit manual approval,
ledger-before-approval, rejection/idempotency and FX/concurrency. This document does **not**
re-derive S1.4. It re-states S1.4 only where S1.10 depends on it (the sentence *"ön ödeme veya
kredi modelinin seçimi iki kademeli kredi onay zincirini baypas edemez"*, test ID **S1-103**), and
cross-references C2 instead of repeating it. Where a C2 gap already owns a fix, this document says
"see C2 G<n>" rather than filing a duplicate gap.

## Step 1 — source inventory: the nine facts that drive the table

Read scope only: spec § S1.4 (l. 66–76) and § S1.10 (l. 123–127), `docs/CODEMAP.md` (read, not
regenerated), and by name `server/marketplace-invariants.ts`, `server/payment-schedule.ts`,
`server/finance-routes.ts`, `server/admin-routes.ts` (agency PATCH), `server/migrations/011`,
`014`, `050`, `079`, `web/finance.js`, `web/app.js` (agency financial form), and the report names of
the existing tests. No repo-wide scan.

**F1 — Both S1.10 percentages already exist as per-DMC columns with a 0 % default.**
`server/migrations/011_marketplace_price_chain.sql` adds `agencies.platform_fee_percent`
(BED4BOOK hizmet bedeli) and `agencies.marketplace_markup_percent` (BED4BOOK markup), both
`numeric NOT NULL DEFAULT 0`, both `CHECK (… BETWEEN 0 AND 100 AND (type = 'master' OR … = 0))`.
So the "DMC bazında varsayılan %0" default and the master-only ownership are DB-enforced, and a
sub-agency cannot carry either percentage.

**F2 — The operator edit path is a single admin route, not a commercial-terms route.**
`adminRouter.patch("/api/admin/agencies/:id")` (`server/admin-routes.ts:605`) is the only writer:
`financialFields = ["marketplaceMarkupPercent", "platformFeePercent"]` (L624), `platformFeePercent`
requires `isPlatformWide` (L629), a `master_agency` may change **only** its own
`marketplaceMarkupPercent` and nothing else in the same request (L607-611), the value must match a
0–100 / ≤3-decimals regex (L634-638), and the write is wrapped in `audit(…, "agency.updated",
{before, after})` (L657). There is no versioning, no effective-from date, and no separate
per-contract rate record — "değer geçerli" in S1.10 means immediately effective.

**F3 — The permission rule is also a pure module, and it is narrower than the route.**
`server/marketplace-invariants.ts`: `mayChangePlatformFee(role)` = `system_admin | back_office`;
`mayChangeOwnMarketplaceMarkup(role, actorAgencyId, targetAgencyId)` = own agency only. The PATCH
route implements the same rule inline but does **not** import these helpers, so the rule is encoded
twice (C2-style duplication risk to flag for the tech lead).

**F4 — Both percentages reach the price snapshot, and the snapshot is immutable.**
Search/quote selects `coalesce(parent.platform_fee_percent, 0)` and the buyer/parent markup
(`server/app.ts:245-248`), the booking path recomputes the same pair (`server/app.ts:466-469`) and
writes `marketplace_buyer_markup_percent`, `marketplace_platform_fee_percent`,
`marketplace_platform_fee` into `booking_nights` (L564; columns from
`server/migrations/014_marketplace_direct_dmc_fee.sql`). Rounding per night lives in
`platformFeeMinor` (`server/pricing.ts:187`). Migration 014 installs
`b4b_prevent_marketplace_price_change()`, so an already-booked fee/markup cannot be edited — the
"Sözleşme oranları fiyat anlık görüntüsüne … yansır" half of S1.10 is built. Audit of the *rate
change* is F2's `agency.updated`; audit of the *applied* rate is the snapshot row.

**F5 — The S1.10 payment default exists as a pure function and is wired to nothing.**
`server/payment-schedule.ts:16` `firstFridayTwoWeeksAfter(checkOut)` returns the first Friday on or
after check-out + 14 days, computed in UTC. The only references in the repo are
`tests/server/payment-schedule.test.ts`, `infra/mutations/M69.mjs` and `docs/CODEMAP.md`. No route
returns a due date, no column stores one, and no screen shows one. "Ödeme varsayılanı check-out +
iki hafta sonraki ilk cuma" is therefore a **library fact, not a product fact**.

**F6 — Contract payment terms today are free text, and the other `payment_terms` is unrelated.**
`dmc_contracts.payment_terms` is `text` (`server/migrations/079_dmc_contract.sql`): the operator
types prose, nothing computes from it, and it is not connected to F5. The other
`payment_terms` in the codebase is `rate_plans.payment_terms` — JSONB
`{dueDaysBeforeCheckIn}` validated by `validateRatePlanTerms` (`server/validation.ts:159`), rendered
by `ratePlanTermsText` (`server/rate-plan-terms.ts:3`) and used by
`server/booking-reminders.ts:23` to date payment reminders. That is a supplier-side rate-plan rule,
not the operator→DMC payment date in S1.10, and the two must not be conflated.

**F7 — The finance ledger is real, append-only, and posted by the database.**
`server/migrations/050_finance_ledger.sql`: `ledger_entries` / `ledger_lines` with
`book_owner_id`, `party_kind`, `reverses_id`, `ledger_post_booking(p_booking)` posting only for
`status = 'approved'` and idempotent by an existing `kind='booking'` row, plus the
`bookings_ledger` trigger posting on → `approved` and posting mirror reversals on
`approved → cancelled/rejected`. Read side is `GET /api/finance/ledger` and
`GET /api/finance/balances` (`server/finance-routes.ts:33` / `:53`) behind `...managers`, scoped by
`scopeOf` (L14): platform roles read the operator book or one DMC book, a DMC reads its own book in
full and only its own lines from the operator book, another DMC's book answers 404, and
sub-agencies get nothing. This is the half of S1-103 that exists.

**F8 — UI: the finance screen from PR #50 is read-only, and the rate editor sits in the admin form.**
PR #50 ("Finance UI: read-only Cari ledger and balances", merged 19 Nov) added `web/finance.js`
(`finance()` at `web/finance.js:2`, 71 lines): a book selector (operator / per-DMC / own), a date
range, balances and journal lines. It has no edit affordance and **no due-date or payment-schedule
column at all**. The only place a fee or markup is edited in the UI is the admin agency form in
`web/app.js:2600-2640` (`marketplaceMarkupPercent`, `platformFeePercent` inputs sent to F2's PATCH).
No screen renders "next payment due" for a DMC or a contract.

**F9 — Test coverage today, by name.**
`tests/server/commercial-terms.integration.test.ts`: `S1-100` (new DMC defaults 0 %/0 %, sell = net),
`S1-101` (DMC A's fee leaves DMC B at 0 %, snapshot + audit row), `S1-101b` (negative / >100 /
non-numeric rejected 400), `S1-101c` (non-operator cannot change another DMC's rate).
`tests/server/payment-schedule.test.ts`: `S1-102a` (default = first Friday ≥ check-out+14),
`S1-102b` (UTC year boundary), `S1-102b` (invalid date throws) — unit only.
`tests/server/finance-ledger.integration.test.ts`: `F1`-`F5` (posting, isolation, append-only,
mirror reversal, credit-pending posts nothing). `tests/server/finance-tenant.integration.test.ts`:
`J8a` (tenant scope, identical 404, sub-agency forbidden on both finance endpoints).
`tests/server/marketplace-price-chain{.test,.integration.test}.ts`: `T1`, `T3`, `T5`, `T6`, `T7`
(fee arithmetic, proforma hides fee, DMC edits own markup only).
`tests/server/dmc-credit.integration.test.ts` covers the S1.4 chain; S1.4 gaps are in
`docs/analysis/C2_credit_chain.md`.
Nothing tests a persisted due date, a per-contract editable due date, a prepayment/credit model
switch, or `mayChangePlatformFee` being the single source of truth for the PATCH route.

Next free migration number observed: **081** (latest on base is `080_dmc_signatures.sql`).
Next free mutation ID observed: **M83** (latest is `M82.mjs`). Issue text said "next free 085 / M83"
for the sibling R4 item; for this lane the counts above are what the base shows.

## Step 2 — spec sentence → test ID → symbol → test

*(to be added in step 2)*

## Step 3 — gaps

*(to be added in step 3)*

## Verification of step 1

Branch `analysis/S1_4_S1_10_commercial_terms` from `origin/claude/clever-thompson-awnwcc`. This
commit adds exactly one file, `docs/analysis/S1_4_S1_10_commercial_terms.md`. No change under
`server/`, `web/`, `src/`, `tests/`, `infra/`, `migrations/` or CI.
