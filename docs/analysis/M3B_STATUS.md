# M3B_STATUS — S1-260..269 transfer: PR, test, UI, gap per ID

| field | value |
| --- | --- |
| Task | #1024 M3B-STATUS |
| Milestone | M3b — transfer sale + transfer operations panel (#903–#906), due 2026-12-28 |
| Base | `claude/clever-thompson-awnwcc` @ `a39becf4` |
| Headline | Transfer has **zero code on base**. All ten clauses are implemented and ID-tagged on `feature/trf-sale-1`, which cannot merge until the transfer contract PR #369 stops conflicting. |

Spec section: **S1.27** (`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:363`), test IDs listed in
prose at `:394`. Contract upload is S1.23 (`:320`, S1-200..203) and is a separate PR (#696).

## 1. Row per ID

Server state is read from the PR verdict comments. "merged into trf-sale-1" means the branch contains
the work, not base. Test counts are `grep -c` of the ID inside the named file on `feature/trf-sale-1`.

| S1 ID | short text (from the spec's own ID line) | server PR + state | test that proves it | UI (#905/#906) | gap |
| --- | --- | --- | --- | --- | --- |
| S1-260 | transfer search and the price chain | #933 sale — open, MERGEABLE, head `9dd423f7`, review note 14:00Z | `trf-sale-1.integration.test.ts` S1-260a..d (4) | not started | Waits on the #369 stack. |
| S1-261 | transfer booking: credit, ledger, proforma, voucher; cancellation policy of the seller | #933 sale | `trf-sale-1.integration.test.ts` S1-261a..j (10) | not started | Voucher/proforma legs exist as route tests; no e-mail leg (see S1-267). |
| S1-262 | flight info added/changed later, audited; the missing ones listed separately | #933 sale + #1011 ops-2 (**REJECTED** @5cf8fbe6) | sale S1-262a..c, ops S1-262a..d (5 in `transfer-ops.integration.test.ts`) | not started | The "missing flights" list lives in the rejected #1011. |
| S1-263 | daily screen: arrival/departure columns, grouping by flight, filters | #943 ops — **merged into trf-sale-1** 13:36Z | `transfer-ops.integration.test.ts` S1-263d/e (+263) | #906 not started | Screen exists only as a route test; no UI PR. |
| S1-264 | vehicle/driver/greeter assignment, one flight split across vehicles, capacity refused, clash warns | #943 merged | ops S1-264 (2 tests) | #906 not started | None server-side. |
| S1-265 | pickup-time suggestion from airport-region value, manual kept, "review" on flight change | #943 merged | ops S1-265b..d (7 references) | #906 not started | None server-side. |
| S1-266 | status transitions and no-show | #943 merged + #1019 cancel (open, no verdict, base `feature/trf-ops-1`) | ops S1-266b (+266), cancel branch adds 266d | #906 not started | Cancel path rides on #1019, unmerged. |
| S1-267 | driver list, hotel pickup list, welcome sign, daily report downloadable, e-mail notice | #943 merged | ops S1-267b (+267) | #906 not started | Documents exist; the e-mail leg has no test on the branch. |
| S1-268 | scope gate — a DMC without the transfer module cannot reach it, foreign record is 404 | #933 sale | sale S1-268a..c | n/a (server gate) | None. |
| S1-269 | manually opened transfer record | #943 merged | ops S1-269 (5) | #906 not started | None server-side. |

Totals: 10 clauses, **all ten have at least one ID-tagged test on `feature/trf-sale-1`**, 0 have code
on base.

## 2. Stack order to base (6 lines)

1. **#369** `feature/tr2a-transfer-contracts` — base-ward, **CONFLICTING**; this is the only PR that would put the first transfer file on base.
2. **#696** `test/s1-200-203-transfer-contract-coverage` — ACCEPTED @6963d5e, MERGEABLE, base = #369's head; contract form + Excel import (S1-200..203).
3. **#933** `feature/trf-sale-1` — MERGEABLE, base = #696's head; carries S1-260..261, S1-268 and, since 13:36Z, all of #943.
4. **#1019** `feature/trf-cancel-1` on `feature/trf-ops-1` — MERGEABLE, no verdict; adds the cancel path (S1-266d).
5. **#1011** `feature/trf-ops-2` — REJECTED @5cf8fbe6; job lookup, region list, missing-flight list.
6. First merge to base is blocked by **#369's conflict alone**; #696 and #933 are mergeable today.

## 3. What this means for 28 Dec

- Server side is nearly done: 9 of 10 clauses tested on the sale branch, one rejected PR (#1011) and one
  unmerged cancel PR (#1019).
- UI is the real gap: **#905 and #906 have no product PR**; the only transfer UI artefacts are the
  plan (`docs/analysis/UI_TRF_E2E_PLAN.md`, PR #1004) and the string table (#923). Eight screens of
  greenfield work remain.
- Order that keeps 28 Dec possible: clear #369 -> merge #696 -> #933 -> #1019, fix #1011, and start
  #905 while that merge train runs.

## 4. Evidence

| claim | anchor |
| --- | --- |
| spec section and ID list | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:363`, `:394` |
| test files | `tests/server/trf-sale-1.integration.test.ts`, `tests/server/transfer-ops.integration.test.ts` on `feature/trf-sale-1` |
| #943 merged into sale | `pulls/943` `merged_at` 2026-11-26T13:36:03Z, `base.ref` = `feature/trf-sale-1` |
| #369 conflicting | `pulls/369` `mergeable: false`, base = `claude/clever-thompson-awnwcc` |
| verdicts | issue comments on `pulls/369` (13:01Z), `/696` (25 Nov 10:27Z), `/933` (14:00Z), `/1011` (14:27Z) |
