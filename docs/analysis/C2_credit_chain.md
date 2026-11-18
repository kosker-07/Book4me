# C2 — Credit chain: operator → DMC → sub-agency (S1-030 … S1-035)

Analysis only. No product code. Backlog item C2 from `docs/BED4BOOK_IS_PLANI.md` (Phase 4).
Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § S1.4 "Kredi zinciri ve rezervasyon onayı".
Branch: `analysis/c2-credit-chain`. Base: `claude/clever-thompson-awnwcc`.

## Step 1 — source inventory (what already exists)

Read scope: spec § S1.4, `server/migrations/030_credit_limit_approval.sql`, then by name
`credit` in `server/app.ts` and `server/dmc-routes.ts`. No repo-wide scan; no `docs/CODEMAP.md`
exists in this repo.

### Schema

| Location | Symbol | What it gives us |
| --- | --- | --- |
| `server/migrations/001_initial.sql` | `agencies` table | `id, name, type ('master'\|'sub'), active` — no credit, currency or payment-term columns at creation |
| `server/migrations/030_credit_limit_approval.sql` | `agencies.credit_limit_eur` | numeric, nullable; `NULL` = no limit. Comment: "credit limit per **sub-agency**" |
| `server/migrations/030_credit_limit_approval.sql` | `bookings_status_check` | adds `'draft'` and `'awaiting_credit_approval'` to the status enum |
| `server/migrations/050_finance_ledger.sql` | `ledger_entries`, `ledger_lines` | double-entry ledger, append-only triggers, balance trigger |
| `server/migrations/050_finance_ledger.sql` | `ledger_post_booking(p_booking)` | posts only for `status = 'approved'`; idempotent by existing `kind='booking'` row |
| `server/migrations/050_finance_ledger.sql` | `bookings_ledger()` trigger | `AFTER UPDATE OF status ON bookings`: posts on transition to `approved`, reverses on `approved → cancelled/rejected` |
| `server/migrations/011_marketplace_price_chain.sql` | `agencies.marketplace_markup_percent`, `agencies.platform_fee_percent` | financial fields on **master** agencies; sub must be 0 (CHECK constraint) |
| `server/migrations/079_dmc_contract.sql` | `dmc_contracts.payment_terms` | contract-level payment terms text; not a credit limit |

### API — sub-agency limit (DMC → sub)

| Location | Symbol | Notes |
| --- | --- | --- |
| `server/dmc-routes.ts` | `GET /api/dmc/subagencies` (line 17) | selects `credit_limit_eur::text` for `type='sub' AND parent_agency_id = $1` |
| `server/dmc-routes.ts` | `GET /api/dmc/subagencies/:id` (line 24) | same, single row, parent-scoped |
| `server/dmc-routes.ts` | `PATCH /api/dmc/subagencies/:id` (line 46-64) | accepts `creditLimitEur`; validates numeric ≥ 0; `NULL` clears; `UPDATE ... WHERE id=$1 AND parent_agency_id=$2` |

### API — over-limit detection and approval (sub agency → DMC)

| Location | Symbol | Notes |
| --- | --- | --- |
| `server/app.ts:603` | `creditExceeded(client, agencyId, paymentAmount, paymentEurPerUnit)` | pure read inside the booking transaction: `sum(payment_amount * payment_eur_per_unit)` over `status IN ('pending','approved')` joined to `booking_price_snapshots`, plus the candidate amount, compared to `agencies.credit_limit_eur`. `NULL` limit → `NULL > x` is not true → no block |
| `server/app.ts:690` | `POST /api/agency/bookings` — `awaitingApproval` | computes `awaitingApproval`; status becomes `awaiting_credit_approval` |
| `server/app.ts:697` | same route — `reserveNights` guard | `awaiting_credit_approval` skips stock reservation (holds no inventory) |
| `server/app.ts:772` | `OWN_SUB` SQL constant | `b.agency_id IN (SELECT id FROM agencies WHERE type='sub' AND parent_agency_id = $X)` |
| `server/app.ts:774` | `GET /api/dmc/credit-approvals` | lists `awaiting_credit_approval` bookings of the caller's own subs |
| `server/app.ts:785` | `POST /api/dmc/credit-approvals/:id/approve` | transactional; `UPDATE ... WHERE status='awaiting_credit_approval'` is the concurrency guard (row lock); re-validates contract, FX, occupancy; `reserveNights`; writes `booking_status_history` and `audit_logs` `booking.credit_approved`; sets status `pending` (not `approved`) |
| `server/app.ts:819` | `POST /api/dmc/credit-approvals/:id/reject` | `transition()` to `rejected` from `awaiting_credit_approval`, parent-scoped |
| `server/app.ts:928` | `POST /api/agency/bookings/:id/cancel` | allows cancel from `draft, awaiting_credit_approval, pending` |
| `server/app.ts:948` | visibility SQL | `b.status <> 'awaiting_credit_approval'` hides waiting bookings from the seller's own list |

### Reporting / isolation touch points

| Location | Symbol | Notes |
| --- | --- | --- |
| `server/report-routes.ts:13` | `STATUSES` | includes `awaiting_credit_approval` |
| `server/report-routes.ts:36` | report scope SQL | hides the waiting booking from the hotel owner unless it is the parent DMC |

### Existing tests

| Location | Test name |
| --- | --- |
| `tests/server/dmc-credit.integration.test.ts:96` | `C1 over the credit limit: booking waits for DMC approval and holds no stock; under the limit it is pending` |
| `tests/server/dmc-credit.integration.test.ts:118` | `C2 exposure counts open bookings: the second booking crosses the limit` |
| `tests/server/dmc-credit.integration.test.ts:127` | `C3 approval takes stock after re-validation; rejection takes none` |
| `tests/server/dmc-credit.integration.test.ts:148` | `C4 another DMC cannot see or decide the booking and gets the same answer as for a missing one` |
| `tests/server/dmc-credit.integration.test.ts:165` | `C5 credit limit editing: validation, clearing, DMC-scoped` |
| `tests/server/dmc-credit.integration.test.ts:189` | `S1-033a a booking awaiting credit approval has no ledger rows` |
| `tests/server/dmc-credit.integration.test.ts:200` | `S1-034a a rejected credit request leaves no ledger rows` |
| `tests/server/dmc-credit.integration.test.ts:213` | `S1-034b approving the booking posts the ledger once; a refused repeat approval posts nothing more` |
| `tests/server/dmc-credit.integration.test.ts:229` | `S1-034c two parallel approvals: one wins, one is refused, exactly one transition and audit row` |

All tests in that file are gated by `skip` when `DATABASE_URL` is unset.

### First read-through conclusions

1. The **DMC → sub-agency** half of the credit chain is built, with tests for S1-033 and S1-034.
2. The **operator → DMC** half is not built: `credit_limit_eur` is documented and enforced only for
   `type='sub'`. No master agency carries a limit, and no operator route sets one.
3. There is no operator approval route for a DMC booking that crosses the operator limit. The only
   approval queue is `GET /api/dmc/credit-approvals`, which is `master_agency` only.
4. No currency or payment-due-day settings exist per agency; `credit_limit_eur` is fixed to EUR.
5. S1-035 (FX determinism + concurrency across the limit check) has no dedicated test.

Details, the spec → test-ID table and the gap list follow in steps 2 and 3.

## Step 2 — spec sentence → test ID → symbol → test

Legend: **BUILT** = symbol exists and does what the spec sentence says for the DMC→sub level.
**PARTIAL** = one level of the chain works, the other level is missing.
**NOT BUILT** = no symbol performs this behaviour at all.

| # | Spec sentence (§ S1.4) | Test ID | Existing symbol `file:symbol` | Existing test |
| --- | --- | --- | --- | --- |
| 1 | "Operator → DMC: the operator sets the DMC credit limit, available balance, currency and payment due date." | **S1-030** | **PARTIAL.** Limit column exists but is sub-only: `server/migrations/030_credit_limit_approval.sql:agencies.credit_limit_eur` (comment says "per sub-agency"), read only for `type='sub'` in `server/dmc-routes.ts:GET/PATCH /api/dmc/subagencies*`. Operator agency write endpoint: NOT BUILT — `server/onboarding-routes.ts:POST /api/operator/dmcs` inserts `agencies(type='master')` with no credit fields; no route carries `creditLimitEur` for a master. Currency: NOT BUILT — the limit is hard-coded to EUR in the column name and in `creditExceeded`. Payment due date: **NOT BUILT** — no `payment_due_days`/`payment_terms` column on `agencies`; the only `payment_terms` are `rate_plans.payment_terms` (jsonb, ordinal 001) and `dmc_contracts.payment_terms` (text, 079), neither is a credit due date. Available balance: **NOT BUILT** — only derived exposure inside `server/app.ts:creditExceeded`; no stored or exposed balance field. | **NONE** |
| 2 | "DMC → its own sub-agencies: the DMC manages limit, payment terms and approval only for its own sub-agencies." | **S1-031** | **PARTIAL.** Limit: `server/dmc-routes.ts:PATCH /api/dmc/subagencies/:id` (`creditLimitEur`, validated `/^\d{1,12}(\.\d{1,2})?$/`, `null` clears, `WHERE id=$1 AND parent_agency_id=$2`), read back in `GET /api/dmc/subagencies` and `GET /api/dmc/subagencies/:id`. Enforcement: `server/app.ts:creditExceeded` (line 603). Own-sub-agencies scoping: `server/dmc-routes.ts` parent predicate on all three routes. Payment terms per sub-agency: **NOT BUILT** (no column). Approval authority: **BUILT** for this level (`server/app.ts:GET/POST /api/dmc/credit-approvals*`). | **BUILT:** `tests/server/dmc-credit.integration.test.ts:C5 credit limit editing: validation, clearing, DMC-scoped`; `:C1`; `:C2` |
| 3 | "Bookings inside the limit follow the other booking rules; an over-limit request is never auto-approved. The DMC approves or rejects an over-limit sub request; the operator approves or rejects an over-limit DMC request." | **S1-032** | **PARTIAL.** Never auto-approved: `server/app.ts:POST /api/agency/bookings` line 690-691 (`awaitingApproval` ⇒ status `awaiting_credit_approval`), stock skipped line 697. DMC decides: `server/app.ts:POST /api/dmc/credit-approvals/:id/approve` (line 785) and `.../reject` (line 819), both `roles("master_agency")` + `OWN_SUB` scope. Operator decides for a DMC: **NOT BUILT** — `roles("master_agency")` is the only role on the approval routes, and no operator queue/approve/reject route exists anywhere (`grep credit` in `server/onboarding-routes.ts`, `server/admin-routes.ts`, `server/contract-routes.ts` returns nothing). Also the DMC-level booking path itself is missing: `POST /api/agency/bookings` is `roles("sub_agency")` only, so a DMC cannot even place the booking that would need operator approval. | **BUILT (DMC level):** `:C1`, `:C3 approval takes stock after re-validation; rejection takes none`, `:C4 another DMC cannot see or decide the booking`. **Operator level: NONE** |
| 4 | "A request awaiting approval cannot be shown as a confirmed booking or a collected transaction; **no ledger row before approval**. Rejection has zero ledger effect. After approval the accounting entry is created once/idempotently. The same approval cannot be processed twice." | **S1-033** | **BUILT (DMC level).** Ledger only on `approved`: `server/migrations/050_finance_ledger.sql:ledger_post_booking` + `bookings_ledger()` trigger (`AFTER UPDATE OF status`, posts on transition to `approved`, reverses on `approved → cancelled/rejected`). Approval stops at `pending`, so no ledger row. Hidden from the seller: `server/app.ts:948` visibility SQL (`b.status <> 'awaiting_credit_approval'`) and `server/report-routes.ts:36`. Operator level inherits this only after the operator path exists. | **BUILT:** `tests/server/dmc-credit.integration.test.ts:S1-033a a booking awaiting credit approval has no ledger rows` (also in `tests/ci/ci3-baseline.json`) |
| 5 | "Rejection has zero ledger effect. After approval the entry is created once/idempotently. The same approval cannot be processed twice." | **S1-034** | **BUILT (DMC level).** Reject: `server/app.ts:POST /api/dmc/credit-approvals/:id/reject` (`transition` to `rejected`, no ledger). Idempotency / double approval: the guarded `UPDATE ... WHERE status='awaiting_credit_approval'` at line 791 is the concurrency gate; a repeat gets 404 `BOOKING_NOT_FOUND` and posts nothing extra. Operator-level reject/idempotency: **NOT BUILT** with S1-032. | **BUILT:** `:S1-034a a rejected credit request leaves no ledger rows`, `:S1-034b approving the booking posts the ledger once; a refused repeat approval posts nothing more`, `:S1-034c two parallel approvals: one wins, one is refused, exactly one transition and audit row` |
| 6 | "In multi-currency, the limit comparison is deterministic with the valid FX rate and the price snapshot; rate, time and approver are stored in the audit. The limit check cannot be exceeded under concurrent requests." | **S1-035** | **PARTIAL.** Deterministic FX input: `server/migrations/006_contracts_nationality.sql:booking_price_snapshots` (`payment_amount`, `payment_eur_per_unit`, `payment_fx_rate_history_id`, `fx_valid_at` are frozen and immutable via `booking_price_snapshots_immutable` trigger); `creditExceeded` sums `payment_amount * payment_eur_per_unit` from the snapshot, not live FX. Rate/time in audit: `server/app.ts:812` `booking.credit_approved` audit carries before/after status and `targetAgencyId`; the approving user is `req.auth!.sub` — **but the FX rate and `fx_valid_at` are not in that audit payload: NOT BUILT (partial).** Concurrency over the limit: **NOT BUILT.** `withTransaction` (`server/db.ts:12`) runs `BEGIN` at default READ COMMITTED, and `creditExceeded` is a plain `SELECT` with no `FOR UPDATE`, no advisory lock and no constraint. Two concurrent bookings for the same sub-agency each see only committed exposure and both pass ⇒ the limit can be exceeded. Nothing serialises on `agencies.id`. | **NONE** (no S1-035 test; `tests/ci/ci3-baseline.json` lists only `S1-034a` from this section) |

### Row summary

| Test ID | Status | Level built | Gap lines |
| --- | --- | --- | --- |
| S1-030 | NOT BUILT | — | operator limit/currency/due-date/balance |
| S1-031 | PARTIAL | limit + approval built; sub payment terms not built |
| S1-032 | PARTIAL | DMC→sub | operator approval + DMC booking path |
| S1-033 | BUILT | DMC→sub | operator level after S1-032 |
| S1-034 | BUILT | DMC→sub | operator level after S1-032 |
| S1-035 | PARTIAL | FX determinism built | FX in audit payload, concurrency lock |

Gap list with Given/When/Then per test ID is step 3.
