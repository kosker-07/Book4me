# TRF-CANCEL-CASES - transfer cancellation worked cases (S1-261, S1-266)

Task #1103. Feeds Jarvis-G's TRF-CANCEL-1 (PR #1019, branch `feature/trf-cancel-1`).
Every policy shape the contract uploader can enter is turned into a worked case:
booking date, service date, cancel time, expected penalty and currency, ledger lines,
operations job status. Edge cases follow the case table.

This is a test-case table, not a spec change. Proposed spec wording is at the end and
belongs on issue #1103, never in a spec file (owner rule 2026-11-25T15:48Z).

## 0. Where the rules live today

| Item | Location | State |
| --- | --- | --- |
| Contract fields `cancellation_type`, `cancellation_policy` | `server/migrations/098_transfer_contracts.sql:20-22` (branch `feature/trf-sale-1`) | on the PR only, 0 files on base |
| Sale-time snapshot of both fields | `server/migrations/146_transfer_sale.sql:45-47` | same |
| Penalty computation | `bed4book_cancel_quote()` extended with a transfer branch, `server/migrations/158_transfer_cancel.sql:15-83` | PR #1019 |
| Ledger posting | `ledger_post_cancel_penalty()` transfer branch, `158_transfer_cancel.sql:87-160` | PR #1019 |
| Operations job follow-up | `transfer_ops_job_from_cancel()` trigger, `158_transfer_cancel.sql:165-186` | PR #1019 |
| Cancel route | `POST /api/transfer/bookings/:id/cancel`, `server/transfer-sale-routes.ts:271-314` | PR #1019 |
| Existing tests | `tests/server/s1-261-transfer-cancel.integration.test.ts` (S1-261c..i, S1-266d/e) | PR #1019 |

The uploader's enum is exactly three values
(`no_show`, `cancellable`, `partially_cancellable`) and the policy object is free-form
jsonb. The only keys the SQL reads are `freeUntilDays`, `penaltyType` (`percent` or
`nights`) and `penaltyValue`. Nothing validates those keys at upload time:
`server/transfer-contract-routes.ts:168-169` only asserts "must be an object".

## 1. Policy shapes the uploader can enter

| # | cancellation_type | cancellation_policy | What the code does |
| --- | --- | --- | --- |
| P1 | `no_show` | `{}` or anything | `type` forces percent/100, `freeUntilDays` forced to 0, fee = full sell price |
| P2 | `cancellable` | `{freeUntilDays:7, penaltyType:"percent", penaltyValue:30}` | free before 7 days out, then 30 percent |
| P3 | `partially_cancellable` | `{freeUntilDays:3, penaltyType:"percent", penaltyValue:100}` | same code path as P2; the type value changes nothing |
| P4 | `cancellable` | `{freeUntilDays:2, penaltyType:"nights", penaltyValue:2}` | on a transfer a `nights` value is read as a **percent** (2 percent) |
| P5 | any | `{}` (the form default) | `penaltyValue` defaults to 0 -> fee is 0 forever, including after the service date |

## 2. Shared fixture for the case table

Fixtures are fixed so the amounts can be checked by hand.

- Contract `TR-C`, currency `EUR` (`currencies.minor_units = 2`), status `active`.
- Product: AYT airport -> Kemer, `private`, sell price **120.00 EUR** per vehicle.
- Sale approved **2026-12-01**; service (`transfer_date`) **2027-01-10**.
- Timezone `Europe/Istanbul` (UTC+3 in January), the function default.
- The sale trigger `transfer_ops_job_from_sale` created one ops job, status `planned`.
- Buyer is a `sub_agency` of the selling DMC unless the case says otherwise.
- Deadline for `freeUntilDays = 7`: 2027-01-03 00:00 +03 = **2027-01-02 21:00Z**.
- Deadline for `freeUntilDays = 3`: 2027-01-07 00:00 +03 = **2027-01-06 21:00Z**.

## 3. Worked cases

All cancel times below are Istanbul local time. "Fee" is the value returned in the
route response (`fee`) and the value used for the ledger line.

| ID | Policy | Sale | Service | Cancel at | Expected fee | Ledger lines | Ops job |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T01 | P1 `no_show` | 2026-12-01, approved | 2027-01-10 | 2027-01-05 10:00 | **120.00 EUR** (100 percent) | `booking_cancel_penalty`, book_owner = seller DMC: sub debit 120.00 / dmc credit 120.00. No sale reversal (gap G1) | `planned` -> `cancelled`, history note "Transfer sale cancelled" |
| T02 | P2, free 7d, 30 percent | 2026-12-01, approved | 2027-01-10 | 2026-12-28 12:00 (before deadline) | **0.00 EUR** | none (fee <= 0 returns early) | `planned` -> `cancelled` (a free cancellation still closes the job) |
| T03 | P2, free 7d, 30 percent | 2026-12-01, approved | 2027-01-10 | 2027-01-08 09:00 (after deadline) | **36.00 EUR** (30 percent of 120.00) | penalty entry: sub debit 36.00 / dmc credit 36.00 | `planned` -> `cancelled` |
| T04 | P3 `partially_cancellable`, free 3d, 100 percent | 2026-12-01, approved | 2027-01-10 | 2027-01-09 18:00 | **120.00 EUR** | penalty entry 120.00 as T01 | `planned` -> `cancelled` |
| T05 | P4 `nights` value 2, free 2d | 2026-12-01, approved | 2027-01-10 | 2027-01-09 08:00 | **2.40 EUR** (120.00 x 2 / 100) | penalty entry 2.40 | `planned` -> `cancelled` |
| T06 | P5 `{}` default | 2026-12-01, approved | 2027-01-10 | 2027-01-20 12:00 (after service) | **0.00 EUR** | none | `planned` -> `cancelled` |
| T07a | P2, free 7d | 2026-12-01, approved | 2027-01-10 | 2027-01-02 23:59:59 (one second before deadline) | **0.00 EUR** | none | `planned` -> `cancelled` |
| T07b | P2, free 7d | 2026-12-01, approved | 2027-01-10 | 2027-01-03 00:00:00 (exactly at deadline) | **36.00 EUR** | penalty entry 36.00 | `planned` -> `cancelled` |
| T08 | P2 variant: sell **99.99**, 33 percent | 2026-12-01, approved | 2027-01-10 | 2027-01-08 09:00 | **33.00 EUR** (32.9967 rounds to 2 minor units) | penalty entry 33.00 | `planned` -> `cancelled` |
| T09 | P2 variant: currency **TRY**, sell 4,500.00, 30 percent | 2026-12-01, approved | 2027-01-10 | 2027-01-08 09:00 | **1,350.00 TRY** (booking currency, no FX at cancel) | penalty entry in TRY: sub debit 1,350.00 / dmc credit 1,350.00 | `planned` -> `cancelled` |
| T10 | P2, direct master sale (buyer agency = seller DMC) | 2026-12-01, approved | 2027-01-10 | 2027-01-08 09:00 | **36.00 EUR** in the response | **none** - buyer is not distinct from seller, the function returns NULL (gap G5) | `planned` -> `cancelled` |
| T11 | P1 `no_show`, booking still `draft` (never approved) | 2026-12-01, draft | 2027-01-10 | 2027-01-05 10:00 | **120.00 EUR** in the response | **none** - the ledger trigger only fires on `approved` -> `cancelled` (gap G7) | `planned` -> `cancelled` |
| T12 | any, booking already `cancelled` | 2026-12-01, approved | 2027-01-10 | second cancel | **409 `CANCEL_NOT_ALLOWED`**, nothing charged | unchanged | unchanged |

Statuses a cancellation may start from: `draft`, `pending`, `awaiting_credit_approval`,
`approved` (`TRANSFER_CANCELLABLE`, `server/transfer-sale-routes.ts:23`). Anything else,
including `cancelled`, `rejected`, `completed`, answers 409.

## 4. Edge cases

| ID | Case | Expected | Current behaviour on PR #1019 |
| --- | --- | --- | --- |
| E01 | Ops marked the job `no_show` (guest did not show), then the agency cancels | Job keeps `no_show` and its history, refusal or an explicit override | Trigger overwrites `no_show` -> `cancelled` with note "Transfer sale cancelled"; the ops fact is lost. Gap G9 |
| E02 | Ops job already `completed` (service performed) | 409, booking stays approved | 409 `CANCEL_NOT_ALLOWED` from the route's scope SQL, plus the trigger raises `check_violation` for any bypassing writer (S1-266d/e) |
| E03 | One flight split across 3 vehicles = 3 bookings, cancel 1 | Only the cancelled booking's fee posts; the other two jobs keep their status | Correct by construction: one job per `transfer_booking_id` (`transfer_ops_jobs.transfer_booking_id UNIQUE`) |
| E04 | FX moved between sale and cancellation | Penalty stays in the booking currency on the frozen sell total, no re-price | Correct; `revalidateFx` is a sale-time guard only |
| E05 | Transfer service at a non-Turkish airport (e.g. LGW 06:00 local) | Deadline anchored to the service airport's local midnight | `p_timezone` defaults to `Europe/Istanbul`; `transfer_contracts` has no timezone column, so a 06:00 LGW service is anchored 3 hours early. Gap G10 |
| E06 | Transfer sold attached to a hotel booking (`parent_booking_id`) | Independent lifecycles; cancelling one does not silently cancel the other | No cascade either way. Cancelling the hotel booking leaves the transfer job planned and its credit exposure untouched - needs a documented rule (gap G11) |
| E07 | Booking in `awaiting_credit_approval` | Cancellable | Route allows it, but `GET /api/bookings/:id/cancel-quote` reports `cancellable: false` for that status (`CANCELLABLE` set in `server/cancel-penalty-routes.ts:26` lacks it). Gap G3 |
| E08 | Penalty accrues and the sub-agency keeps selling | Accrued penalty should count against the credit limit | `creditExceeded` reads `pending`/`approved` booking snapshots only (`server/credit.ts` on `feature/trf-sale-1`), so an unpaid penalty never consumes the limit. Gap G8 |
| E09 | Caller sends `at` / a back-dated cancellation | Server time decides | `at` is ignored, `bed4book_cancel_quote(..., now())` is used (S1-261g) |
| E10 | Cancel note | Stored in booking status history | `note` is trimmed and capped at 500 chars, default "Transfer cancelled by the agency" |
| E11 | Agency cancels a transfer booked by its own sub-agency (DMC session) | 404, never a fee | 404 `BOOKING_NOT_FOUND` (S1-261e/h) - a DMC may not cancel on the sub's behalf |
| E12 | No ops job exists (job deleted, manual booking) | Cancellation still works, no crash | Job lookup is optional; the sale trigger normally guarantees one row |

## 5. Gaps and fix proposals

| ID | Gap | Proposal |
| --- | --- | --- |
| G1 | A transfer approval posts **no sale journal**: `ledger_post_booking` joins `hotels` (`server/migrations/050_finance_ledger.sql:70-71`), and a transfer has `hotel_id NULL`, so the sale never enters the ledger | Add a transfer branch to `ledger_post_booking` (seller = `transfer_contracts.owner_agency_id`), mirroring the 158 penalty branch. Until then every transfer case shows "no sale reversal" |
| G2 | `partially_cancellable` has no rule of its own; only `no_show` is special-cased (`158:39`, `158:53`) | Either give the value a rule (e.g. penalty applies from `freeUntilDays`, capped at `penaltyValue` percent) or drop the value from the enum |
| G3 | Status sets disagree: cancel route allows `awaiting_credit_approval`, the quote endpoint reports it non-cancellable | Use one exported set for both routes |
| G4 | A `{}` policy silently means "free cancellation forever", even after the service date | Require `penaltyValue` at upload when `cancellation_type` is not `no_show`, or default to 100 percent after the deadline |
| G5 | Direct master sale computes a fee but posts no ledger line (buyer = seller) | Decide: either skip the fee in the response too, or book it as a contra entry so revenue matches the screen |
| G6 | The marketplace branch of `ledger_post_cancel_penalty` is unreachable for transfers (`market := false`, `158:110`) because the sale route only sells the buyer's own DMC products | Keep it (future-proof) but say so in the test file, or delete it with a comment |
| G7 | A penalty on a booking cancelled from `draft`/`pending` is reported but never posted; only `approved` -> `cancelled` posts | State the rule in the response (e.g. `posted: false`) so the agency is not told it owes money that never appears in its statement |
| G8 | Accrued penalties are outside `creditExceeded` | Add unpaid `booking_cancel_penalty` debits to the exposure query |
| G9 | Cancelling after an ops `no_show` overwrites the ops fact | Refuse with 409 when the job is `no_show`, or keep `no_show` and record the cancel on the booking only |
| G10 | Deadline anchored to `Europe/Istanbul` for every service airport | Add a timezone (or airport-local offset) to `transfer_contracts`, default TR |
| G11 | Hotel cancel and transfer cancel are unrelated even when `parent_booking_id` links them | Document the rule; optionally warn on the cancel screen when a linked transfer exists |

Test-case gaps on PR #1019 (the table above supplies them): T02-T09, T11, T12 and
E01, E03, E07, E12 have no test today. S1-261c..i cover the no-show fee, the free
window, foreign tenants, the `nights`-as-percent pin, caller-supplied time, missing
quote and the completed-job race.

## 6. Proposed spec lines (post on #1103, do not edit the spec file)

- S1-261 (new paragraph): "The cancellation fee is computed from the terms snapshotted
  on the transfer at sale: `no_show` uploads are never refundable; otherwise
  `freeUntilDays`, `penaltyType` and `penaltyValue` apply, anchored to the service
  date's local midnight. The fee is charged in the booking currency and posted once
  per booking (`booking_cancel_penalty`)."
- S1-261 (new paragraph): "A penalty is posted only when the cancellation reverses an
  approved booking's journal. A booking cancelled before approval returns the computed
  fee but posts nothing."
- S1-266 (new sentence): "An operations job in `no_show` keeps that status when the
  sale is cancelled." (pending G9 decision)
- S1-261 (new sentence): "A contract policy with no `penaltyValue` is rejected at
  upload for `cancellable` and `partially_cancellable` contracts." (pending G4)

## 7. Verification commands

```bash
git fetch origin feature/trf-cancel-1
git show origin/feature/trf-cancel-1:server/migrations/158_transfer_cancel.sql | sed -n '15,83p'   # quote
git show origin/feature/trf-cancel-1:server/migrations/158_transfer_cancel.sql | sed -n '87,160p'  # ledger
git show origin/feature/trf-cancel-1:server/transfer-sale-routes.ts | sed -n '271,314p'            # route
git show origin/feature/trf-cancel-1:tests/server/s1-261-transfer-cancel.integration.test.ts | grep -nE "^test\("
```

Manual spot check of one case against a database that has 098+146+153+158 applied:

```sql
-- T03: 30 percent of 120.00 after the 7-day deadline
SELECT * FROM bed4book_cancel_quote('<booking-uuid>', '2027-01-08 06:00+00');
-- expect penalty_type=percent, penalty_value=30, free_until_days=7, fee=36.00
```

## 8. Numbers to reuse in the TRF-CANCEL-1 review

- Policy keys read by the code: 3 (`freeUntilDays`, `penaltyType`, `penaltyValue`).
- Cancellable start statuses: 4.
- Ops job statuses: 7 (`planned`, `vehicle_assigned`, `en_route`, `picked_up`,
  `completed`, `no_show`, `cancelled`); exactly 1 is final for cancellation (`completed`).
- Worked cases: 13 (T01-T12, T07 split a/b). Edge cases: 12. Gaps: 11.
- Tests present on the branch for this flow: S1-261c, d, e, f, g, h, i + S1-266d, e = 9.
