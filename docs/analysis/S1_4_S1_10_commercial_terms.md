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

Legend: **BUILT** = a symbol performs this behaviour. **PARTIAL** = the state exists but nothing
exercises or enforces part of the sentence. **NOT BUILT** = no symbol performs it at all.
Line numbers were re-read from the working tree at `1edeb12` (base `354a7f8`).

| # | Spec sentence | Test ID | Existing symbol `file:symbol` | Existing test |
| --- | --- | --- | --- | --- |
| 1 | § S1.10, sentence 1a: "BED4BOOK hizmet bedeli **DMC bazında varsayılan %0**, BED4BOOK markup **DMC bazında varsayılan %0**". | **S1-100** | **BUILT.** `server/migrations/011_marketplace_price_chain.sql` adds `agencies.platform_fee_percent` (L8) and `agencies.marketplace_markup_percent` (L6), both `numeric NOT NULL DEFAULT 0`; `agencies_platform_fee_range` (L22) and `agencies_marketplace_markup_range` (L18) each add `BETWEEN 0 AND 100 AND (type = 'master' OR … = 0)`, so the zero default is also the only legal value for a sub-agency. Read back into search at `server/app.ts:248` and into the agency form at `web/app.js:2602`, `web/app.js:2608` (defaults `?? "0"` at `:2604`, `:2610`). | `tests/server/commercial-terms.integration.test.ts:157` "S1-100 new DMC defaults to fee 0 % and markup 0 %, sell price equals the net price"; arithmetic side: `tests/server/marketplace-price-chain.test.ts:33` "zero percentages preserve the original net". |
| 2 | § S1.10, sentence 1b: "operatör her ikisini de geçerli herhangi bir değere değiştirebilir." | **S1-101** | **BUILT, one writer.** `adminRouter.patch("/api/admin/agencies/:id")` (`server/admin-routes.ts:605`): `financialFields` L624, `hasFinancial` guard L625-628 (master agency only, never a sub, never by another DMC), `platformFeePercent` requires `isPlatformWide` L629, value must match the 0–100 / ≤3-decimal regex L634-638 (`INVALID_PERCENTAGE` L637), the `UPDATE` writes both columns L648-649. "Geçerli değer" therefore means 0–100 with at most 3 decimals — there is no effective-from date and no per-contract rate record, so a new value is effective on the next quote. | `commercial-terms.integration.test.ts:192` "S1-101 …", `:250` "S1-101b … 400 and no change", `:276` "S1-101c non-operator roles cannot change another DMC's fee or markup"; `tests/server/marketplace-price-chain.integration.test.ts:141` "T6 permissions: DMC edits only its own markup, platform fee is operator-only". |
| 3 | Acceptance (§ S1.10): "DMC bazında bağımsız düzenleme." | **S1-101** | **BUILT.** The write targets one `agencies` row by id (`server/admin-routes.ts:651` `WHERE id = $1`) and the read side re-reads the buyer's own parent (`server/app.ts:248`, `:469` coalesce on `parent.platform_fee_percent`), so a rate is per-DMC by construction. | `commercial-terms.integration.test.ts:192` "S1-101 operator fee on DMC A leaves DMC B at 0 % and snapshots A's new rate with an audit row". |
| 4 | § S1.10 sentence 1, read as a permission rule: only the operator may set these two numbers, a DMC only its own markup. | **S1-101** | **PARTIAL — the rule is encoded twice.** `server/marketplace-invariants.ts:3` `mayChangePlatformFee` (`system_admin`/`back_office`) and `:6` `mayChangeOwnMarketplaceMarkup` (own agency only) are the pure statement of it and are tested in isolation, but `grep` shows the only importers of that module are its own unit test — `server/admin-routes.ts:605-638` re-implements the same rule inline with `isPlatformWide` and the `id !== req.auth!.agencyId` comparison. The route can drift from the helpers with nothing failing. | Unit: `tests/server/marketplace-invariants.test.ts:2` "platform fee operator-only", `:3` "DMC own markup only". Behaviour: `commercial-terms.integration.test.ts:276`, `marketplace-price-chain.integration.test.ts:141`. **NONE** asserts the route uses the helpers. |
| 5 | § S1.10, sentence 2a: "Sözleşme oranları fiyat anlık görüntüsüne … yansır." | **S1-101** | **BUILT.** Percentages are selected at search (`server/app.ts:248`) and at quote (`server/app.ts:469`), mapped to the candidate at `server/app.ts:320` / `:489`, priced by `platformFeeMinor` (`server/pricing.ts:187`, per-night half-up, called at `server/pricing.ts:109`, `server/app.ts:525`) and written into `booking_nights.marketplace_platform_fee_percent` / `marketplace_platform_fee` (`server/app.ts:564`, `:574`; columns from `server/migrations/014_marketplace_direct_dmc_fee.sql:4-5`). Immutability: `b4b_prevent_marketplace_price_change()` (`014_marketplace_direct_dmc_fee.sql:7-24`) raises on any change to the eight marketplace price columns. | `marketplace-price-chain.test.ts:14` "T1 unit: platform fee adds five percent of net, rounded per night", `:48` "T1 unit: direct DMC sale includes fee while distribution chain does not"; `marketplace-price-chain.integration.test.ts:166` "T7 search total = draft total = booking total in every price scenario"; `commercial-terms.integration.test.ts:192` also asserts the snapshot columns. |
| 6 | § S1.10, sentence 2b: "Sözleşme oranları … ve audit'e yansır." | **S1-101** | **BUILT, but under a generic action.** The rate change is audited inside the same transaction as the write: `audit(…, "agency.updated", "agency", id, { targetAgencyId, before, after })` (`server/admin-routes.ts:656-657`), with `before` captured at L645 and `after` after the update — so the old and new percentages are both in the payload. There is no dedicated action name for a commercial-terms change, so a fee edit is indistinguishable from a rename or an `active` flip without reading the JSON payload. The *applied* rate is separately auditable through the immutable snapshot row (row 5). | `commercial-terms.integration.test.ts:192` (asserts an audit row exists next to the snapshot). **NONE** filters by action to show a fee change is findable in the audit stream. |
| 7 | § S1.10, sentence 3a: "Operatörün DMC'ye ödeme varsayılanı **check-out tarihinden iki hafta sonraki ilk cuma**". | **S1-102** | **PARTIAL — library fact only.** `server/payment-schedule.ts:16` `firstFridayTwoWeeksAfter(checkOut)` returns the first Friday on/after check-out + 14 days, UTC, with strict `YYYY-MM-DD` parsing and a calendar-validity check (L8-14). It is wired to nothing: the only references in the repo are `tests/server/payment-schedule.test.ts:3`, `infra/mutations/M69.mjs:13` and `docs/CODEMAP.md`. No route returns a due date, no column stores one (`grep -rn -e due_date -e dueDate -e next_due server/` hits only `server/booking-reminders.ts:23`, which is a rate-plan rule, see row 8), and no screen shows one. | **UNIT ONLY:** `tests/server/payment-schedule.test.ts:5` "S1-102a default DMC payment date is the first Friday on/after check-out +14 days", `:11` "S1-102b payment date crosses the year boundary in UTC", `:15` "S1-102b invalid check-out date throws". No integration test asserts a due date anywhere. |
| 8 | § S1.10, sentence 3b: "her DMC sözleşmesinde ayrıca düzenlenebilir." | **S1-102** | **NOT BUILT.** `dmc_contracts.payment_terms` is plain `text` (`server/migrations/079_dmc_contract.sql:25`): the operator types prose, nothing computes from it, and it carries no date. There is no `payment_due_date`-shaped column on `dmc_contracts` and no route that writes one. Do not conflate with the *other* `payment_terms`: `rate_plans.payment_terms` is JSONB `{dueDaysBeforeCheckIn}` validated by `validateRatePlanTerms` (`server/validation.ts:159`), rendered by `ratePlanTermsText` (`server/rate-plan-terms.ts:3`) and dated by `server/booking-reminders.ts:23` — a supplier rate-plan rule, not the operator→DMC payment day. | **NONE.** |
| 9 | Acceptance (§ S1.10): "sözleşmeye özgü ödeme günü." | **S1-102** | **NOT BUILT (UI).** PR #50 added `web/finance.js` (`finance()` at `web/finance.js:2`, 71 lines): book selector, date-range filter, balances and journal lines, read-only. It renders no due date and no payment schedule column, and no other screen shows a per-DMC or per-contract payment day. The only finance edit affordance in the whole UI is the two percentage inputs in the admin agency form (`web/app.js:2602`, `web/app.js:2608` → row 2's PATCH). | **NONE.** |
| 10 | § S1.10, sentence 4: "Ön ödeme veya kredi modelinin seçimi iki kademeli kredi onay zincirini baypas edemez." (cross-refs § S1.4, S1-030 … S1-033) | **S1-103** | **PARTIAL, and the first half has no subject.** The chain exists one level down: `creditExceeded` (`server/app.ts:610-617`) sums a sub's open exposure in EUR against `agencies.credit_limit_eur` (`server/migrations/030_credit_limit_approval.sql:5`), an over-limit booking is created as `awaiting_credit_approval` and holds no stock (`server/app.ts:698`, stock reserved only when not awaiting at `:706`), and only the parent DMC approves or rejects (`/api/dmc/credit-approvals/:id/approve` at `server/app.ts:792`, `…/reject` at `:826`). "Limit aşımı hiçbir zaman otomatik onaylanmaz" holds at that level; the operator→DMC level is **NOT BUILT** — see `docs/analysis/C2_credit_chain.md` G1/G3. But there is **no prepayment/credit model field anywhere in `server/`** (`grep -rn -e payment_method -e paymentMethod -e credit_model -e prepayment server/` → no hits; the prepayment logic lives only in the `src/` demo), so the "seçimi … baypas edemez" clause has nothing to select and cannot be tested today. | `tests/server/dmc-credit.integration.test.ts` (S1.4 chain, see C2); ledger side `tests/server/finance-ledger.integration.test.ts:72` "F1 … nothing before approval", `:133` "F5 … credit-pending bookings post nothing". **NONE** is named S1-103 and none selects a payment model. |
| 11 | § S1.4 sentence 4 (in force through S1-103): "onaydan önce ledger kaydı oluşturulmaz … Onay sonrası muhasebe kaydı tekil/idempotent oluşturulur." | **S1-103** | **BUILT in the database.** `ledger_post_booking(p_booking)` (`server/migrations/050_finance_ledger.sql:63`) returns early unless the booking is `approved` and skips when a non-reversed `kind='booking'` entry already exists (L67-69), i.e. idempotent; the `bookings_ledger` trigger (`050_finance_ledger.sql:115-124`) posts on → `approved` and posts mirror reversals on `approved → cancelled/rejected` via `ledger_reverse_booking` (L103-112). `ledger_entries_immutable` / `ledger_lines_immutable` (L47-49) make correction-by-edit impossible, and `ledger_entries_reversed_once` (L27) blocks a double reversal. Rejection has no ledger effect because nothing is ever written pre-approval. | `finance-ledger.integration.test.ts:72` "F1 … nothing before approval", `:105` "F3 the ledger is append-only and every entry must balance", `:120` "F4 cancelling an approved booking posts mirror reversals … no double reversal". |
| 12 | § S1.10 / § S1.9 finance scope: what a DMC may see of these money numbers. | **S1-103** | **BUILT.** `GET /api/finance/ledger` (`server/finance-routes.ts:33`) and `GET /api/finance/balances` (`server/finance-routes.ts:53`) sit behind `...managers` and are scoped by `scopeOf` (`server/finance-routes.ts:13-24`): a platform role reads the operator book or one named DMC book, a DMC reads its own book in full and only its own lines from the operator book (the `onlyParty` filter, `PARTY` at L26 hides the counterpart), another DMC's book answers `404 NOT_FOUND` like a missing one, and a sub-agency has no route to either. Date range validated at L25-29. | `finance-ledger.integration.test.ts:86` "F2 isolation: a DMC sees its own book and only its own operator lines; another DMC 404; sub-agency 403"; `tests/server/finance-tenant.integration.test.ts:73` "J8a tenant scopes, identical 404 and forbidden sub-agency on both finance endpoints", `:95`, `:104`. |

### Row summary

| Test ID | Status | What exists | Gap lines |
| --- | --- | --- | --- |
| S1-100 | **BUILT** | 0 % defaults + master-only CHECK, both percentages per-DMC | none |
| S1-101 | **BUILT**, 2 holes | operator PATCH with range/role guards, per-DMC isolation, price snapshot + DB immutability, before/after audit | row 4 (rule duplicated, helpers unused by the route), row 6 (generic `agency.updated` action for a commercial-terms change) |
| S1-102 | **PARTIAL** | pure `firstFridayTwoWeeksAfter` + 3 unit tests | rows 7–9: no persisted due date, no per-contract editable due date (`payment_terms` is free text), no UI column |
| S1-103 | **PARTIAL** | sub→DMC over-limit approval, ledger posted by DB only on approval, idempotent + reversible, finance read isolation | row 10: no payment-model field exists to select, so the bypass clause is untestable; operator→DMC approval level missing (owned by C2 G3) |

Cross-references so nothing is filed twice: the operator→DMC limit, the DMC→sub payment terms,
over-limit manual approval at the operator level, ledger-before-approval and FX/concurrency are
**owned by `docs/analysis/C2_credit_chain.md` G1 … G6**. This document adds gaps only for rows 4,
6, 7, 8, 9 and 10.

## Step 3 — gap list for the coder (what to build, with Given/When/Then)

Analysis only. Nothing below is built yet. Each block names the gap, the smallest shape that closes it,
and the test that proves it. Test names follow the existing `S1-1NN <letter> <sentence>` convention so
`tests/ci/ci3-baseline.json` can list them, and every integration test keeps the file's existing
`const skip = !process.env.DATABASE_URL …` guard.

**Migration note.** Highest file in `server/migrations/` at writing: `080_dmc_signatures.sql`; highest
mutation `infra/mutations/M82.mjs`. Reserved by a sibling analysis: **084 / M79** (O5), next free after
that is **085 / M83** (`docs/analysis/O5_admin_gate.md:344`), and C2 G1 wants a credit-settings
migration too. **Do not pick a number — take what Claude assigns.** Slots named below: G4 wants one
nullable column on `dmc_contracts` and G6 wants one model field (on `dmc_contracts` or `agencies`,
question 2); G1, G2, G3 and G5 need no schema change.

**Test files.** G1–G3: extend `tests/server/commercial-terms.integration.test.ts` (it already seeds
DMC A/B, the operator/back-office/master tokens and the request helper). G4: extend
`tests/server/dmc-contract.integration.test.ts` (S1-041a–d already post full contract bodies through
`POST /api/operator/dmcs/:id/contracts`). G5 is a `tests/e2e/*.e2e.mjs` Playwright flow — there is no
DOM harness for `web/` beyond that. G6: extend `tests/server/dmc-credit.integration.test.ts` (seeds the
two-level chain) with ledger assertions in the shape of `tests/server/finance-ledger.integration.test.ts`
F1/F5.

### G1 — S1-101: the PATCH route must call the pure rule, not re-encode it (table row 4)

**PARTIAL** (row 4). `server/marketplace-invariants.ts:3` `mayChangePlatformFee` and `:6`
`mayChangeOwnMarketplaceMarkup` implement the rule and are unit-tested
(`tests/server/marketplace-invariants.test.ts:2-3`), but `adminRouter.patch("/api/admin/agencies/:id")`
(`server/admin-routes.ts:605`) re-encodes the same rule inline (L607-611 self-markup lock, L624-630
financial-fields gate via `isPlatformWide`) and never imports the module. A future edit to either copy
silently diverges — the same duplication pattern C2 flags for the credit rule.

Build:
1. In `server/admin-routes.ts`, import both helpers and replace the inline checks: the self-markup lock
   becomes `!mayChangeOwnMarketplaceMarkup(role, req.auth!.agencyId, id)` and L629 becomes
   `!mayChangePlatformFee(req.auth!.role)`. The `agency.type !== "master"` guard stays in the route (the
   helper is role-only). Behaviour must not change — `isPlatformWide` and `mayChangePlatformFee` accept
   the same two roles today; if they do not line up, fix the helper and say so in the PR body.
2. Do not add an `agency.type` parameter to the helpers unless the route check cannot stay — one rule,
   one place, smallest diff.

```
Given the repo at head after the refactor
 When tests/server/marketplace-invariants.test.ts runs
 Then all three existing unit tests still pass unchanged
Given a master_agency token that does not own DMC B
 When it PATCHes /api/admin/agencies/B with marketplaceMarkupPercent "5"
 Then 403 and B's columns are unchanged                       (S1-101c must not regress)
Given a back_office token
 When it PATCHes platformFeePercent "3" on DMC A
 Then 200 and the new snapshot prices with 3 %                 (S1-101 must not regress)
```

Done means `grep -n mayChange server/admin-routes.ts` returns hits and S1-101/S1-101b/S1-101c stay
green without edits.

### G2 — S1-101: a commercial-terms change must be findable in the audit stream (table row 6)

**PARTIAL** (row 6). The rate edit is audited, but as the generic `agency.updated` action
(`server/admin-routes.ts:656`) shared with renames, `active` flips and `documentLanguage` edits. Finding
"who changed DMC A's fee when" needs a JSON payload scan, and no test asserts otherwise
(`commercial-terms.integration.test.ts:192` only proves a row exists next to the snapshot).

Build (no schema change):
1. In the same transaction, when `hasFinancial` is true, audit with action `agency.commercial_terms_updated`
   instead of `agency.updated`; keep `agency.updated` for requests that touch no financial field. Same
   `before`/`after` row JSON, so nothing is lost.
2. Add the test below; assert the row is findable by action alone.

```
Given DMC A at fee 0 % and an operator token
 When PATCH /api/admin/agencies/A sends platformFeePercent "2.5"
 Then 200 and one audit row with action agency.commercial_terms_updated targeting A
 And that row carries before.platform_fee_percent 0 and after.platform_fee_percent 2.5
Given the same token PATCHes only { name: "new name" }
 Then 200 and the audit action is agency.updated, not agency.commercial_terms_updated
Given the operator audit list filtered by action agency.commercial_terms_updated
 Then only fee/markup edits appear, no rename rows
```

Ask first whether a new action string breaks the operator audit screen's filter list (question 1);
if it does, keep `agency.updated` and land only the assertion half.

### G3 — S1-102: expose the default due date where the money is read (table row 7)

**PARTIAL — library fact only** (row 7). `firstFridayTwoWeeksAfter` (`server/payment-schedule.ts:16`)
is correct and unit-tested, but no route returns a due date, so no screen or export can show one
(`grep -rn -e due_date -e dueDate server/` hits only the unrelated rate-plan reminder rule).

Build:
1. In `GET /api/finance/ledger` (`server/finance-routes.ts:33`), add `b.check_out` to the projection
   (the bookings join at L39 is already there) and return `paymentDueDate:
   firstFridayTwoWeeksAfter(check_out)` on every entry that carries a booking; null otherwise. Pure
   function, no schema change; the spec calls the default a derivation, so deriving it keeps it
   consistent when G4's override lands (override wins — question 3).
2. One integration assertion here is enough; the schedule math itself is already S1-102a/b.

```
Given an approved booking on DMC A with check_out 2027-03-10 and its ledger entry posted
 When the operator (or A's own DMC user) reads GET /api/finance/ledger for that month
 Then the entry for that booking carries paymentDueDate "2027-03-26"
Given an entry with booking_id null
 Then paymentDueDate is null and the rest of the response shape is unchanged
Given DMC B reads the same range
 Then B sees no paymentDueDate for A's bookings (scopeOf already hides the rows, J8a/F2)
```

### G4 — S1-102: make the due date a real, per-contract editable field (table row 8)

**NOT BUILT** (row 8). `dmc_contracts.payment_terms` is prose (`079_dmc_contract.sql:25`, trimmed to
1000 chars in `readContract` at `server/onboarding-routes.ts:141`); nothing computes from it. The
sentence "her DMC sözleşmesinde ayrıca düzenlenebilir" needs a typed date, and per
`docs/analysis/C2_credit_chain.md` question 2 the agreed home is `dmc_contracts`.

Build:
1. Migration (slot from Claude): `ALTER TABLE dmc_contracts ADD COLUMN payment_due_date date NULL`.
   NULL means "use the S1-102 default" — do **not** backfill a copy of the default, so an override
   stays visibly an override.
2. `readContract` (`server/onboarding-routes.ts:117`): accept `paymentDueDate` (`YYYY-MM-DD` or null);
   when present it must be `>= starts_on` (flag if Claude wants `>= ends_on` instead); `contractJson`
   (L103) returns it. Version semantics unchanged: the route copies nothing from the previous version,
   so saving v2 without the field silently loses the override — pin whatever Claude decides (inherit
   vs. require) in the test, question 3.
3. G3's endpoint must then prefer the contract's `payment_due_date` over the derived default
   (which version: max, or the O5 signed-active one — question 3).

```
Given DMC A with no override and an operator token
 When the operator saves contract v1 with paymentDueDate null
 Then v1 stores payment_due_date null and the finance read still derives the default Friday
Given the operator saves v2 with paymentDueDate "2027-04-09"
 Then v2 stores that date, v1 stays readable with null, and the dmc.contract.saved audit row
  carries both values in before/after
Given paymentDueDate earlier than starts_on
 Then 400 INVALID_INPUT { field: "paymentDueDate" } and no version is appended
Given a DMC user or a foreign actor posts the same body
 Then 403 — the existing S1-041c guard covers the new field with no extra code
```

### G5 — S1-102: the finance screen must show the payment day (table row 9)

**NOT BUILT (UI)** (row 9). `web/finance.js` (71 lines) renders Balances and Ledger tables with a book
selector and date range, and has no due-date column; `tests/e2e/` has no S1-102 flow. Once G3 puts
`paymentDueDate` on the ledger payload this is a rendering change only.

Build:
1. In `web/finance.js`, add a "Due" column to the ledger entries table (the `table(…)` heading list
   near L38-50) rendering `paymentDueDate`, with `—` for null. No new fetch, no new state.
2. `tests/e2e/finance-due-date.e2e.mjs`: log in as the operator, open Finance, filter to the seeded
   month, assert the row shows the expected date; follow the shape of `tests/e2e/admin-login.e2e.mjs`.

```
Given an approved booking whose derived due date is 2027-03-26 and the operator logged in
 When the operator opens the Finance screen filtered to that month
 Then the ledger table has a Due column and the row shows 2027-03-26
Given an entry with paymentDueDate null
 Then its Due cell shows "—" and the table still renders
Given a DMC user of A opening their own book
 Then the same column renders from their own scoped rows and nothing extra leaks
```

### G6 — S1-103: there is no payment-model choice, so the bypass clause has no subject (table row 10)

**NOT BUILT, untestable today** (row 10). The clause "Ön ödeme veya kredi modelinin seçimi iki kademeli
kredi onay zincirini baypas edemez" presumes a selectable prepayment/credit model. `server/` has none
(the concept exists only in the dead demo `src/domain/accounting.js` — `AC.preSet`, prepayment holds).
The chain exists one level down (`creditExceeded` `server/app.ts:610`, `awaiting_credit_approval`
`:698`, DMC approve/reject `:792`/`:826`); the operator→DMC level is owned by C2 G1/G3, and the ledger
half is already green (F1/F5). Do not invent the field before Claude answers — this is the one gap
whose *shape* needs a decision first (questions 2 and 4).

Build (after Claude picks the carrier — `dmc_contracts.payment_model` or `agencies.payment_model`;
suggested values `credit | prepayment`, default `credit` so existing tenants are unchanged):
1. Persist the model on the carrier and expose it in the operator-side read that already owns that row.
2. The invariant to encode is that approval and ledger posting never read the model:
   `ledger_post_booking` (`050_finance_ledger.sql:63`) posts only on `approved`, and the credit gate
   (`server/app.ts:698`) sets `awaiting_credit_approval` independent of any commercial field. The test
   is therefore a *pin*: put the chain over its limit with the model set to `prepayment` and prove the
   flow is identical to `credit`.
3. If a future story lets prepayment change cash timing (like the demo's hold/release), that is a new
   spec paragraph and a new gap — not this one.

```
Given a credit chain at its limit and payment_model prepayment
 When the buyer books over the limit
 Then the booking is awaiting_credit_approval, holds no stock, and posts no ledger entry —
 identical to the same booking with payment_model credit
Given that pending booking and any token other than the approving parent
 When it calls approve
 Then 403/409 and status unchanged — no auto-approval path keys off the model
Given the parent approves twice (existing idempotency guard)
 Then exactly one ledger posting, the second call is a no-op (S1-034 re-proved with the model set)
```

### Build order for the coder

| Order | Gap | Why first |
| --- | --- | --- |
| 1 | G1 route uses the pure rule | Pure refactor, no schema; locks the rule before either copy drifts |
| 2 | G2 dedicated audit action | Small, no schema; finishes the S1.10 audit sentence |
| 3 | G3 due date on the ledger read | Small read-only server change; unblocks the UI |
| 4 | G5 Due column + e2e | Rendering only once G3 exists; makes S1-102 visible |
| 5 | G4 `payment_due_date` on contracts | Needs a migration slot from Claude; then G3 prefers it |
| 6 | G6 payment-model pin | Needs Claude's decision; pairs with C2 G1/G3 for the operator level |

G1 and G2 touch the same route — one PR. G3+G5 are one vertical slice. G6 before C2 G1/G3 can pin only
the sub→DMC level; say so in the PR body rather than building the operator level twice.

### Questions for tech lead (do not block on these)

1. **G2 audit action name.** Is `agency.commercial_terms_updated` acceptable to the operator audit
   screen and its filters, or must the action stay `agency.updated` with payload-only distinction?
2. **G6 carrier for the payment model.** `dmc_contracts` (per contract version, sits next to
   `payment_due_date`) or `agencies` (per credit line, like `credit_limit_eur`)? C2 question 2 leans
   contract; this doc has no strong pull.
3. **G3/G4 precedence and versioning.** When v(n) sets a date, does a newly saved v(n+1) inherit it or
   must the operator re-enter it (the current route copies nothing)? And which version does the finance
   read use — max version, or the O5 signed-active one?
4. **G6 scope guard.** Confirm S1-103 means only "the model never bypasses the chain" (a pin, G6 as
   written), not "prepayment changes pricing or cash timing" — the latter needs its own spec paragraph
   before any build.
5. **Migration slots.** G4 (and G6 if separate) need numbers. 081–083 look unused on base, but 084/M79
   is O5-reserved and C2 wants a slot too — please hand out one assignment so three lanes don't collide.

## Verification of this step

Docs only. The step 3 commit touches exactly one file, `docs/analysis/S1_4_S1_10_commercial_terms.md`.
No change under `server/`, `web/`, `src/`, `tests/`, `infra/`, `migrations/` or CI. `docs/` is not
compiled by `tools/build.js` and no test reads this file, so the build and test gates are unaffected.
Symbols cited in step 3 were re-checked against the working tree at `3fdb25f`:
`server/marketplace-invariants.ts:3,6`, `server/admin-routes.ts:605-657`, `server/finance-routes.ts:33`,
`server/payment-schedule.ts:16`, `server/onboarding-routes.ts:103,117,141,148`,
`server/migrations/050_finance_ledger.sql:63`, `web/finance.js`, `tests/e2e/admin-login.e2e.mjs`.

## Verification of step 1

Branch `analysis/S1_4_S1_10_commercial_terms` from `origin/claude/clever-thompson-awnwcc`. This
commit adds exactly one file, `docs/analysis/S1_4_S1_10_commercial_terms.md`. No change under
`server/`, `web/`, `src/`, `tests/`, `infra/`, `migrations/` or CI.

## Verification of the branch

Docs only. `docs/` is not compiled by `tools/build.js` and no test reads this file, so the build and test
gates are unaffected. Every symbol, line number and file name cited in steps 1 to 3 was re-read from the
working tree at `a7c5955`: `server/marketplace-invariants.ts:2-7`, `server/admin-routes.ts:605-657`,
`server/finance-routes.ts:13-24,33,53`, `server/payment-schedule.ts:16`, `server/pricing.ts:187`,
`server/app.ts:245-248,466-469,564,610-617,698,706,792,826`, `server/validation.ts:159`,
`server/rate-plan-terms.ts:3`, `server/booking-reminders.ts:23`, migrations `011`, `014`, `030`, `050`,
`079`, `web/finance.js:2`, `web/app.js:2600-2640`, and the named tests under `tests/server/`.
No product code touched — `server/`, `web/`, `src/`, `tests/`, `infra/` and CI unchanged.
`docs/CODEMAP.md` was read only and never regenerated.

Whole-branch evidence for the reviewer: against the merge-base `354a7f8` the branch changes exactly one
path, `docs/analysis/S1_4_S1_10_commercial_terms.md` (`git diff --name-status`), added, no deletions
elsewhere. Base is `claude/clever-thompson-awnwcc`; the base may advance during review, and this analysis
cites base symbols as of `354a7f8`. S1.4 is not re-derived here — `docs/analysis/C2_credit_chain.md` owns
it, and this document only carries S1-103 and cross-references C2 gaps.
