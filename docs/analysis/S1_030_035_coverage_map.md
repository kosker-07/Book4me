# S1-030 … S1-035 coverage map (step 1, issue #662)

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § S1.4 "Kredi zinciri ve rezervasyon onayı".
Branch: `test/s1-030-035-credit-chain`, base `claude/clever-thompson-awnwcc` @ `4eb3809`.
Method: read § S1.4, `docs/analysis/C2_credit_chain.md`, `tests/server/dmc-credit.integration.test.ts`,
`git log --all -S"S1-03" -- tests/`, then the credit-related files of the open PRs below. No repo-wide scan.

## Map

| Clause | Spec sentence | Existing test on base | Open-PR branch | Status |
| --- | --- | --- | --- | --- |
| S1-030 | Operator → DMC: limit, available balance, currency, payment due date | **none** | PR #233 `feature/c2b-operator-credit-s1-030` @ `c93ecb1`: `S1-030a..f` in `tests/server/dmc-credit.integration.test.ts`; migration `083_dmc_credit_line.sql`; `server/onboarding-routes.ts:GET/PATCH /api/operator/dmcs/:id/credit` | **COVERED on open PR (ready, server CI green), not on base.** Do not duplicate. |
| S1-031 | DMC → its own sub-agencies: limit, payment terms, approval, scoped to own subs | `dmc-credit.integration.test.ts`: `C1` (limit blocks), `C2` (exposure counts), `C5` (limit edit: validation, clear, parent-scoped) | — | **PARTIAL.** Limit + scoping covered. Per-sub **payment terms are NOT BUILT** (no column, no field) and have no test. |
| S1-032 | Over-limit is never auto-approved; correct parent decides (DMC for a sub, operator for a DMC) | `C1` (waits, holds no stock), `C3` (approve/reject), `C4` (another DMC and the sub get 404/403) — DMC→sub level only | PR #233 adds the operator DMC credit line but **no operator approval queue** (`grep operator/credit-approvals` = 0) | **PARTIAL.** DMC→sub built. Operator→DMC approval **NOT BUILT**; a DMC also cannot place the booking (`POST /api/agency/bookings` is `sub_agency` only). No test. |
| S1-033 | No ledger row before approval; waiting request is not a confirmed booking | `S1-033a` (no ledger rows while waiting) | — | **BUILT at DMC→sub level.** Operator level inherits only after S1-032. |
| S1-034 | Reject has zero ledger effect; approval posts once/idempotently; no double processing | `S1-034a`, `S1-034b`, `S1-034c` (parallel approvals) | — | **BUILT at DMC→sub level.** Operator level inherits only after S1-032. |
| S1-035 | Multi-currency limit comparison is deterministic from the frozen FX snapshot; rate, time, approver in audit; concurrent requests cannot exceed the limit | **none** | PR #528 `feature/cache1b-quote-lock` (S4-023 frozen quote FX) and PR #478 `feature/fx2-manual-rate-pin` (S1-097/098) are **adjacent only**; neither tests the credit-limit comparison or its concurrency | **PARTIAL.** Frozen snapshot input exists (`booking_price_snapshots`), but the `booking.credit_approved` audit carries no FX rate / `fx_valid_at`, and `creditExceeded` (`server/app.ts:759`) is a plain `SELECT` with **no `FOR UPDATE` / advisory lock**, so concurrent bookings can exceed the limit. No test. |

## Adjacent coverage (not one of S1-030..035)

- Draft PR #649 `test/s1-061-062-dmc-mail-credit` adds `S1-062a` in `dmc-credit.integration.test.ts`:
  cancelling an open booking releases exposure and clears the DMC approval queue. Related to S1-031/S1-032
  but not a clause of S1.4.
- `tests/server/out2-api-booking.integration.test.ts` (PR #495 branch) has S4-009 credit-chain cases for the
  outbound API customer. A different chain (API customer → operator), not S1-030..035.

## Consequences for step 2

- S1-030 red tests already exist on PR #233. They are not duplicated here.
- `tests/server/dmc-credit.integration.test.ts` is owned by open PR #233, so new tests go into a new file
  `tests/server/credit-chain-s1-030-035.integration.test.ts`.
- Red tests needed for the uncovered parts: S1-031 per-sub payment terms, S1-032 operator→DMC approval,
  S1-033/S1-034 at the operator level (after S1-032), and S1-035 FX in audit + concurrent over-limit.
- Step 3 may need one migration (per-sub payment terms and/or the operator queue). The issue says ask Claude
  on #60 before reserving one; this map does not claim a number.

## Mutation IDs

`M168` and `M169` are reserved by the issue. Highest existing on base is `M165`, so both are free.
