# M3B_STATUS_2 - transfer line board

| field | value |
| --- | --- |
| Task | #1458 M3B-STATUS-2 |
| Milestone | M3b - transfer sale + operations (due 2026-12-28) |
| Spec | S1.27 `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:363`, test IDs in prose at `:394` |
| Base | `claude/clever-thompson-awnwcc` @ `b963cab4` (last merge); measured at tip `39a8cb61` (codemap bot refresh) |
| Measured | 2026-11-28T15:38Z, every cell read from the PR/issue API in this window |

Headline: **the line is unblocked.** #369 - the only base-ward transfer PR - was CONFLICTING on 26 Nov
and is now `clean` and green at `1b95cfb0`. Everything else sits on the branch below it, and the two
blocking facts have both moved: #933 is ACCEPTED **at its head**, and no child is dirty on a real code
conflict (the two dirty ones are base-drift merges).

## 1. Item board

"Verdict on head" compares the sha named in the newest ACCEPTED/REJECTED comment with the PR head.
"drifted" means the verdict names an older commit, so merging it would land unreviewed commits.

| item | PR | head | base of PR | state | CI at head (server/web) | Claude verdict on that head | blocker | next owner |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| #369 transfer contracts (S1.23, base-ward) | #369 | `1b95cfb0` | `claude/clever-thompson-awnwcc` | clean, 16 files | success / success | ACCEPTED `e75b5f2b`, **drifted** (head moved) | none; the conflict cleared | merger: merge first |
| #903 TRF-SALE-1 (S1-260..262, 268) | #933 | `c4a99784` | `feature/tr2a-transfer-contracts` | clean, 26 files | success / success | ACCEPTED `c4a99784`, **at head** | waits on #369 only | merger after #369 |
| #904 TRF-OPS-1 (S1-263..267, 269) | #943 (merged into trf-sale-1 26 Nov 13:36Z) + #1011 | `f7e5d554` (#1011) | `feature/trf-sale-1` | #1011 clean, 4 files | success / success | #1011 ACCEPTED `27f00c86`, **drifted** | #1011 needs a head-level re-review or an explicit delta note | author (jarvis-l) + Claude |
| #905 UI-TRF-1 (sale UI) | #1059 | `9b91e3bd` | `ui/claude-pc-crm-2` | clean, web only | n/a / success | none | stacked on the CRM UI chain, not on transfer code | Claude-PC |
| #906 UI-TRF-2 (ops panel) | #1116 | `efe75984` | `ui/claude-pc-trf-1` | clean | n/a / success | none | waits on #1059 | Claude-PC |
| #1011 ops-2 (job lookup, region list, missing-flight list) | #1011 | `f7e5d554` | `feature/trf-sale-1` | clean, 4 files | success / success | ACCEPTED `27f00c86`, **drifted** | verdict sha older than head | Claude re-review |
| #1105 TRF-OPS-3 (single job read, crew update) - issue **closed** | #1148 | `8bdaa26d` | `feature/trf-sale-1` | **dirty**, 13 files | success / success | none | dirty on base drift, and no verdict | author base merge, then review |
| #1128 scope fails closed (S1.3, S1.27) | #1128 | `58eaf815` | `feature/trf-sale-1` | clean, 5 files | success / success | ACCEPTED `fb8f261d`, **drifted** | verdict sha older than head | Claude re-review |
| #1058 FX unavailable currency (S1-260) | #1058 | `a9380eea` | `feature/trf-sale-1` | **unstable**, 14 files | running / **FAIL** | ACCEPTED `f82ed75e`, **drifted** | web red at head: `Browser checks (login, admin pages, mobile menu)`, run 46157873778 at 15:03Z | author (jarvis-l) |
| #1019 TRF-CANCEL-1 (S1-261c..i, 266d/e) | #1019 | `da9fa468` | `feature/trf-sale-1` | **unstable**, 16 files | **FAIL** / success | ACCEPTED `17945feb`, **drifted** | server red at head: `CI policy contracts (tests/ci, no database)`, run 46159766589 at 15:25Z | author (jarvis-l) |

Both reds are step-level, not test-level. #1019's server red is the `tests/ci` policy step: the branch
carries 12 `infra/mutations/M*.mjs` files plus an edited `tests/ci/ci3-baseline.json`, so the policy
check runs against a base that has moved. #1058's web red is the browser-checks step. Neither log line
shows a failing server test.

## 2. Also open on the line (not in the task list, but they change the order)

| PR | branch | head | base | state | CI (server/web) | verdict |
| --- | --- | --- | --- | --- | --- | --- |
| #1020 ops review fixes | `fix/trf-ops-1-review-fixes` | `c471d221` | `feature/trf-sale-1` | **dirty**, green | success / success | ACCEPTED `c471d221`, at head |
| #1026 agency transfer list | `feature/trf-list-1` | `37d8b75f` | `feature/trf-sale-1` | draft, clean | success / success | none |
| #1115 transfer publish | `feature/trf-publish-1` | `e1c65157` | `feature/trf-sale-1` | draft, dirty | success / success | none |
| #1213 policy rework | `feature/trf-policy-1` | `6529b16d` | `feature/trf-sale-1` | draft, unstable | **FAIL** / success | none |

#1020 is the one that matters outside the task list: ACCEPTED at head and green, but dirty, so it
needs the same base merge as #1148. The two clean drafts (#1026, #1115) are the agency-side list and
the publication switch - both are behind the pilot guide's known gap.

## 3. S1-260..S1-269 mapped to a test

Read from `feature/trf-sale-1` @ `c4a99784` (the #933 head) plus the child branches that add the
missing legs. Counts are `test(` titles that carry the ID.

| S1 | what the spec asks | test file @ branch | IDs (count) | status |
| --- | --- | --- | --- | --- |
| S1-260 | search and the price chain | `trf-sale-1.integration.test.ts` @ sale | 260a-d (4) | covered |
| S1-261 | booking, credit, ledger, proforma, voucher, seller cancellation policy | `trf-sale-1.integration.test.ts` @ sale | 261a-n (14; 261b has 3 titles) | covered |
| S1-261 cancel legs | cancel a sold transfer, fee, journal reversal | `s1-261-transfer-cancel.integration.test.ts` @ #1019 | 261c-i (7) + 266d, 266e | **only on #1019**, red CI |
| S1-262 | flight info added or changed, audited; missing ones listed separately | sale file 262a-c (3) + ops file 262, 262b (2) | 5 | covered except the missing-flights list |
| S1-262 missing flights | jobs without flight data | `transfer-ops.integration.test.ts` @ #1011 (262d) | 1 | **only on #1011**, verdict drifted |
| S1-263 | daily screen: arrival/departure, group by flight, filters | ops file @ sale (263); #1011 adds 263d/e; #1148 adds 263 in `trf-ops-3.integration.test.ts` | 1 / 2 / 1 | base leg covered, filters only on #1011 |
| S1-264 | vehicle/driver/greeter, capacity refused, clash warns | ops file @ sale 264, 264b; #1148 adds 264 | 2 + 1 | covered |
| S1-265 | pickup suggestion, manual time kept, review on flight change | ops file @ sale 265, 265b-d | 4 | covered |
| S1-266 | status transitions, no-show, cancel closes the job | ops file @ sale 266, 266b | 2 | cancel half only on #1019 |
| S1-267 | driver list, hotel list, welcome sign, daily report, e-mail notice | ops file @ sale 267, 267b | 2 | covered server-side; no e-mail leg |
| S1-268 | scope gate, foreign record 404 | sale file 268a-c + ops 268, 268b | 5 | covered |
| S1-269 | manually opened transfer record | ops file @ sale (3 titles) | 3 | covered |

All ten clause IDs have at least one ID-tagged title on `feature/trf-sale-1`. **None of them is on
base**: a `git ls-tree -r origin/<base> server` filtered on `transfer` returns 0 paths, so
`tests/server/trf-*` cannot run there.

## 4. Stack order, bottom-up

```
claude/clever-thompson-awnwcc   (base b963cab4)
+- #369  feature/tr2a-transfer-contracts   clean, green, ACCEPTED drifted   <- merge 1
   +- #933  feature/trf-sale-1             clean, green, ACCEPTED at head   <- merge 2
      +- #1020 fix/trf-ops-1-review-fixes  dirty, green, ACCEPTED at head   <- merge 3 (base merge first)
      +- #1128 feature/trf-scope-1         clean, green, ACCEPTED drifted   <- merge 3/4
      +- #1011 feature/trf-ops-2           clean, green, ACCEPTED drifted   <- merge 3/4
      +- #1148 feature/trf-ops-3           dirty, green, no verdict         <- base merge + review
      +- #1058 fix/trf-fx-1                web red at head                  <- fix CI first
      +- #1019 feature/trf-cancel-1        server red at head (tests/ci)    <- fix CI first
      +- #1026 feature/trf-list-1          draft, clean                     <- not reviewable yet
      +- #1115 feature/trf-publish-1       draft, dirty                     <- not reviewable yet
      +- #1213 feature/trf-policy-1        draft, server red                <- not reviewable yet
UI, independent of the merge train, stacked on the CRM UI chain:
ui/claude-pc-crm-2 +- #1059 ui/claude-pc-trf-1 +- #1116 ui/claude-pc-trf-2
```

Read from `base.ref` plus `mergeable_state` only; no code was read. #1020, #1128, #1011, #1148, #1058
and #1019 all target `feature/trf-sale-1`, so they are siblings: their relative order is free, and
each merge makes the next one dirty until it is base-merged.

## 5. M3b read

1. **Server work is queued, not missing.** Ten of ten clauses have ID-tagged tests, and the only two
   red heads are CI-step reds on children. The critical path is one merge (#369), then one merge
   (#933), then a fan of six siblings.
2. **Verdict drift is the real review cost.** Five PRs (#369, #1011, #1128, #1058, #1019) are ACCEPTED
   at an older sha. A merger who reads "ACCEPTED" and merges lands unreviewed commits, so each needs a
   re-review at head or an explicit "delta is a base merge" note from the author.
3. **UI is the thin end.** Both UI PRs are green and clean but carry no verdict, and #1059's base is
   the CRM UI branch, so the transfer screens cannot reach base before that chain does. #905 and #906
   remain the 28 Dec risk, not the server.
4. **Two product gaps stay open behind this line:** the agency-side transfer list (#1026, draft) and
   the "publish to sub-agencies" switch (#1115, draft and dirty).

## 6. Evidence

| claim | anchor |
| --- | --- |
| #369 clean and green at head | `pulls/369` -> `1b95cfb0`, `mergeable_state: clean`, check-runs `server=success, web=success` |
| #933 ACCEPTED at head | comment 2026-11-28T07:01Z names `c4a99784`, equal to `pulls/933.head.sha` |
| children base = `feature/trf-sale-1` | `pulls/{1011,1019,1020,1058,1128,1148}.base.ref` via the API |
| #1019 server red | run 46159766589 (2026-11-28T15:25Z), job `server`, step `CI policy contracts (tests/ci, no database)` |
| #1058 web red | run 46157873778 (2026-11-28T15:03Z), job `web`, step `Browser checks (login, admin pages, mobile menu)` |
| cancel legs only on #1019 | `tests/server/s1-261-transfer-cancel.integration.test.ts` exists on `feature/trf-cancel-1` only |
| missing-flight list only on #1011 | `transfer-ops.integration.test.ts` on `feature/trf-ops-2` carries 262d, 263d, 263e |
| no transfer code on base | `git ls-tree -r origin/<base> server` filtered on `transfer` returns 0 paths |
| spec lines | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:363` (S1.27), `:394` (ID list) |
