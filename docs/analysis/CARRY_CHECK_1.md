# CARRY CHECK 1 - merge-only proof for the remaining ACCEPTED PRs with a moved head

Task #1508. Lane SERHAT (docs/analysis only, no branch is changed). Measured 2026-11-28 19:39 UTC at repo base `1e7b75b4`.
Predecessor: `docs/analysis/VERDICT_LEDGER_1.md` (#1501 / PR #1504, measured 19:20 UTC on the same base).

## What is checked

For each row the branch's own commit list (`GET /pulls/<n>/commits`, so base commits do not leak in) is walked in order:

1. **Reviewed point** - the ledger's verdict sha for section-1 rows; for the section-4 rows that carry an `ACCEPTED` with no sha, the newest branch commit whose committer date is not after the verdict comment (date pinning).
2. **Merges after that point** - every commit whose parent count is 2 or more.
3. **Re-merge test** - `git merge-tree --write-tree <parent1> <parent2>` with the parents recorded in the merge commit, then compare the resulting tree with the merge commit's own tree.

Outcomes per merge:

| outcome | meaning |
|---|---|
| `identical` | the clean re-merge reproduces the recorded tree byte for byte - nothing the reviewer did not see |
| `generated only` | differs only on `docs/CODEMAP.md` and/or `tests/ci/ci3-baseline.json`, and the baseline keeps exactly the union of both parents' mutation ids |
| `mechanical` | every differing non-generated file resolves to one parent byte for byte, or is exactly the base's own diff applied (`base-change-applied`) |
| `needs review` | at least one non-generated file differs from both parents (`hand-merged`), keeps extra/lost baseline ids, or was edited after a clean merge (`post-merge-edit`) |

Rows are in #1196 section-3 order where the ledger gave one (only #1225, order 13); the rest are by PR number.

## Row set

* **18 of the 32** section-1 `merge-only after the verdict - ACCEPTED` rows. The 14 already confirmed with a `[CLAUDE] ACCEPTED carries @<current head>` comment are excluded (#438 #447 #491 #602 #625 #638 #642 #707 #710 #748 #907 #917 #1093 #1261).
* **All 21** section-4 `verdict names no sha` rows: 7 carry an `ACCEPTED` whose date pins the head (#404 #419 #444 #621 #792 #831 #901) and 14 have no ACCEPTED / REJECTED / HOLD comment at all, so there is no verdict to carry; they are listed with the whole-branch merge list for information only.
* **#846** keeps its earlier `ACCEPTED carries @f44bf089` (2026-11-28T05:29Z), but the head moved to `44b9a48e` with one later base merge. That merge is `identical`, so the carry still holds - recorded, not re-opened.

## Summary

| merge result | PRs |
|---|---|
| identical | 4 |
| mechanical | 19 |
| needs review | 11 |
| no merge after the reviewed point | 5 |
| **total** | **39** |

In total **110 merge commits** were re-merged: 47 reproduce their recorded tree exactly, 67 resolve only generated files (`docs/CODEMAP.md`, `tests/ci/ci3-baseline.json` unions), 11 hand-merge a non-generated file, 6 take the base side of a conflicting file verbatim, and 4 edit files inside a merge commit that merged cleanly.

Read this way: **23 of 39 rows carry mechanically** (identical + mechanical). **11 rows** have at least one merge after the verdict that touched a non-generated file, so the verdict does not cover the head; that is a re-review or an explicit carry decision from the tech lead, not a bug. **5 rows** have no commit after the reviewed point; 4 of those (all section 4) have no verdict at all, so the carry question does not apply to them yet.

Exact-head CI is independent of the carry result and is shown in the table: #564 has `server` failure, #616 has `server` failure, #871 has `web` cancelled, #544 has both cancelled, #648 / #921 / #954 / #658 have no `web` run (UI path filter).

## A. Per PR

| PR | row | reviewed sha | head | merges after reviewed point | merge result | mergeable | server / web at head |
|---|---|---|---|---|---|---|---|
| #233 | S1 | `370f7a9f` | `877111e0` | 1 | mechanical | clean | success / success |
| #315 | S4-no verdict | `-` | `44658edb` | 0 | no merge | dirty | cancelled / cancelled |
| #346 | S1 | `b4965040` | `f449c5ae` | 6 | mechanical | dirty | success / success |
| #369 | S1 | `e75b5f2b` | `1b95cfb0` | 2 | needs review | clean | success / success |
| #389 | S4-no verdict | `-` | `59d85c3c` | 1 | needs review | dirty | - / success |
| #404 | S4-ACCEPTED | `4a022dfc (date)` | `4a022dfc` | 0 | no merge | dirty | - / cancelled |
| #408 | S1 | `fe4bdb8a` | `50334610` | 6 | needs review | dirty | success / success |
| #419 | S4-ACCEPTED | `b1a223b8 (date)` | `b1a223b8` | 0 | no merge | dirty | - / cancelled |
| #422 | S4-no verdict | `-` | `e0316a13` | 1 | mechanical | clean | cancelled / - |
| #444 | S4-ACCEPTED | `d47e9f23 (date)` | `d47e9f23` | 0 | no merge | clean | success / success |
| #459 | S1 | `95cd5d3c` | `d4c23190` | 1 | mechanical | dirty | success / success |
| #478 | S1 | `2d29ff39` | `d0c94d2c` | 3 | mechanical | dirty | success / success |
| #492 | S4-no verdict | `-` | `b0f36275` | 16 | mechanical | dirty | success / success |
| #493 | S4-no verdict | `-` | `a001b0c5` | 2 | needs review | clean | cancelled / cancelled |
| #506 | S4-no verdict | `-` | `224b566e` | 2 | mechanical | dirty | success / success |
| #509 | S4-no verdict | `-` | `a00e16ad` | 2 | identical | dirty | success / success |
| #517 | S1 | `86b8de12` | `2312f1b2` | 1 | needs review | clean | success / success |
| #522 | S4-no verdict | `-` | `8ad9454f` | 12 | needs review | dirty | success / success |
| #528 | S4-no verdict | `-` | `97963266` | 4 | mechanical | clean | success / success |
| #537 | S1 | `cf23fed3` | `0e00f477` | 3 | mechanical | dirty | success / success |
| #539 | S1 | `7b04c466` | `9c54809f` | 1 | needs review | dirty | success / success |
| #544 | S4-no verdict | `-` | `eadf9736` | 0 | no merge | unstable | cancelled / success |
| #564 | S1 | `ebc94e82` | `39b15dbc` | 1 | identical | unstable | failure / success |
| #616 | S1 | `787c3ca7` | `cfc56140` | 3 | mechanical | dirty | failure / - |
| #621 | S4-ACCEPTED | `0810915c (date)` | `25323142` | 3 | mechanical | dirty | success / success |
| #624 | S4-no verdict | `-` | `5537841f` | 5 | mechanical | dirty | success / success |
| #648 | S4-no verdict | `-` | `4eb36b0d` | 2 | mechanical | dirty | success / - |
| #651 | S4-no verdict | `-` | `ecf09ace` | 4 | mechanical | dirty | success / success |
| #658 | S1 | `5247c1f5` | `4e887098` | 6 | needs review | dirty | success / - |
| #792 | S4-ACCEPTED | `dfffdac2 (date)` | `380f6d85` | 2 | identical | dirty | success / success |
| #831 | S4-ACCEPTED | `e3f5dcc6 (date)` | `58fd3b10` | 1 | needs review | clean | success / success |
| #846 | S1 | `f44bf089` | `44b9a48e` | 1 | identical | dirty | success / success |
| #871 | S1 | `a561998b` | `11685285` | 4 | needs review | clean | - / cancelled |
| #901 | S4-ACCEPTED | `74471203 (date)` | `a080aeb0` | 2 | mechanical | clean | success / success |
| #921 | S1 | `1959aac4` | `fd2d2bbb` | 4 | mechanical | dirty | success / - |
| #926 | S1 | `a798d67b` | `85c537de` | 2 | mechanical | dirty | success / success |
| #954 | S4-no verdict | `-` | `d0d11ea0` | 3 | mechanical | dirty | success / - |
| #1225 | S1 | `147fbbac` | `8cb045ec` | 1 | needs review | clean | success / success |
| #1393 | S1 | `e03f10e3` | `be502c16` | 2 | mechanical | clean | success / success |

## B. Every merge that is not `identical`

Resolution column wording: `= branch side` / `= base side` means the merge result is byte-equal to that parent's copy of the file; `base change applied` means the diff against the branch parent equals the base's own diff against the merge base; **bold** entries are the ones that put `needs review` on the row.

| PR | merge | committed | conflicted files | resolution against the branch side | class |
|---|---|---|---|---|---|
| #233 | `877111e0` | 2026-11-28T13:47Z | `docs/CODEMAP.md`, `tests/ci/ci3-baseline.json` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (100 ids) | generated only |
| #346 | `0b51024a` | 2026-11-25T14:52Z | `tests/ci/ci3-baseline.json` | `tests/ci/ci3-baseline.json` ci3 union by id (90 ids) | generated only |
| #369 | `27aa14c2` | 2026-11-27T18:13Z | `docs/CODEMAP.md`, `tests/ci/ci3-baseline.json`, `tools/codemap.mjs` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (97 ids); `tests/ci/codemap.test.mjs` = base side; `tools/codemap.mjs` = base side | mechanical |
| #369 | `1b95cfb0` | 2026-11-28T05:50Z | `server/contract-import-routes.ts` | **`server/contract-import-routes.ts`** hand-merged +9/-16; **`server/transfer-contract-routes.ts`** edited after merge +13/-5; **`tests/server/dmc-contract-amend.integration.test.ts`** edited after merge +4/-4; **`tests/server/tr2b-transfer-contract-routes.test.ts`** edited after merge +10/-7 | needs review |
| #389 | `4324e544` | 2026-11-22T20:07Z | `web/styles.css` | **`web/styles.css`** hand-merged +22/-5 | needs review |
| #408 | `aedd8516` | 2026-11-25T18:53Z | - | `docs/CODEMAP.md` CODEMAP | generated only |
| #408 | `dee79ac2` | 2026-11-25T20:12Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #408 | `50334610` | 2026-11-27T23:00Z | `server/app.ts` | **`server/app.ts`** hand-merged +112/-33 | needs review |
| #422 | `190c2edc` | 2026-11-28T10:32Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #459 | `d4c23190` | 2026-11-26T19:07Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #478 | `cf51b416` | 2026-11-25T16:12Z | `tests/ci/ci3-baseline.json` | `tests/ci/ci3-baseline.json` ci3 union by id (90 ids) | generated only |
| #478 | `c99f4e03` | 2026-11-25T18:53Z | - | `docs/CODEMAP.md` CODEMAP | generated only |
| #478 | `d0c94d2c` | 2026-11-26T10:46Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #492 | `a77feab9` | 2026-11-22T14:53Z | `tests/ci/ci3-baseline.json` | `tests/ci/ci3-baseline.json` ci3 union by id (88 ids) | generated only |
| #492 | `143f923b` | 2026-11-26T00:18Z | `tests/ci/ci3-baseline.json` | `tests/ci/ci3-baseline.json` ci3 union by id (90 ids) | generated only |
| #492 | `356bea4b` | 2026-11-26T00:25Z | `tests/ci/ci3-baseline.json` | `tests/ci/ci3-baseline.json` ci3 union by id (90 ids) | generated only |
| #492 | `7135f466` | 2026-11-26T01:31Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #492 | `277e3049` | 2026-11-26T01:31Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #492 | `3d29eb2e` | 2026-11-26T09:16Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #492 | `bacd8aad` | 2026-11-26T15:47Z | `docs/CODEMAP.md`, `tests/ci/ci3-baseline.json` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (92 ids) | generated only |
| #492 | `92af3751` | 2026-11-26T18:54Z | `docs/CODEMAP.md`, `tests/ci/ci3-baseline.json` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (92 ids) | generated only |
| #492 | `1bea67ca` | 2026-11-28T15:52Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #492 | `14d3e101` | 2026-11-28T15:59Z | `docs/CODEMAP.md`, `tests/ci/ci3-baseline.json` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (101 ids) | generated only |
| #493 | `bf665fb7` | 2026-11-22T12:42Z | `tests/ci/ci3-baseline.json` | **`server/migrations/113_dmc_ai_settings.sql`** edited after merge +11/-0; `tests/ci/ci3-baseline.json` ci3 union by id (88 ids) | needs review |
| #493 | `f1711dc4` | 2026-11-22T14:48Z | `tools/codemap.mjs` | `tests/ci/codemap.test.mjs` = base side; `tools/codemap.mjs` = base side | mechanical |
| #506 | `930a2ce8` | 2026-11-23T08:27Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #517 | `2312f1b2` | 2026-11-24T18:24Z | `server/ai/owner-routes.ts` | **`server/ai/owner-routes.ts`** hand-merged +1/-1 | needs review |
| #522 | `03d19e93` | 2026-11-27T00:49Z | `server/ai/owner-routes.ts`, `tests/ci/ci3-baseline.json` | **`server/ai/owner-routes.ts`** hand-merged +1/-1; `tests/ci/ci3-baseline.json` ci3 union by id (93 ids) | needs review |
| #522 | `8d9b37e7` | 2026-11-27T02:45Z | `tests/ci/ci3-baseline.json` | `tests/ci/ci3-baseline.json` ci3 union by id (95 ids) | generated only |
| #528 | `13763a05` | 2026-11-25T18:51Z | - | `docs/CODEMAP.md` CODEMAP | generated only |
| #528 | `97963266` | 2026-11-26T10:45Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #537 | `49c8af0d` | 2026-11-25T18:51Z | `tests/ci/ci3-baseline.json` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (90 ids) | generated only |
| #537 | `653e2060` | 2026-11-26T10:45Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #537 | `0e00f477` | 2026-11-26T19:06Z | `tests/ci/ci3-baseline.json` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (92 ids) | generated only |
| #539 | `9c54809f` | 2026-11-24T18:16Z | `AGENTS.md` | **`AGENTS.md`** hand-merged +12/-1 | needs review |
| #616 | `bbf3b8d9` | 2026-11-25T18:51Z | `tests/ci/ci3-baseline.json` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (90 ids) | generated only |
| #616 | `264c9a80` | 2026-11-26T10:46Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #616 | `cfc56140` | 2026-11-26T18:18Z | `tests/ci/ci3-baseline.json` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (92 ids) | generated only |
| #621 | `d6a0b209` | 2026-11-25T18:51Z | `tests/ci/ci3-baseline.json` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (90 ids) | generated only |
| #621 | `c4901cae` | 2026-11-26T10:46Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #621 | `25323142` | 2026-11-26T16:37Z | `tests/ci/ci3-baseline.json` | `tests/ci/ci3-baseline.json` ci3 union by id (92 ids) | generated only |
| #624 | `f5eff384` | 2026-11-20T23:33Z | `tests/ci/ci3-baseline.json` | `tests/ci/ci3-baseline.json` ci3 union by id (78 ids) | generated only |
| #624 | `8f452e3b` | 2026-11-24T07:18Z | `tests/ci/ci3-baseline.json` | `tests/ci/ci3-baseline.json` ci3 union by id (90 ids) | generated only |
| #648 | `876cc9d7` | 2026-11-26T10:45Z | `docs/CODEMAP.md`, `tests/ci/ci3-baseline.json` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (90 ids) | generated only |
| #648 | `4eb36b0d` | 2026-11-26T18:17Z | `tests/ci/ci3-baseline.json` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (92 ids) | generated only |
| #651 | `185ee549` | 2026-11-24T19:48Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #651 | `72f7b1fc` | 2026-11-25T16:12Z | `docs/CODEMAP.md`, `tests/ci/ci3-baseline.json` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (90 ids) | generated only |
| #651 | `c64a2130` | 2026-11-26T10:45Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #658 | `162da833` | 2026-11-26T22:58Z | `tests/ci/ci3-baseline.json` | `tests/ci/ci3-baseline.json` ci3 union by id (93 ids) | generated only |
| #658 | `020c35cc` | 2026-11-27T03:26Z | `tests/ci/ci3-baseline.json` | `tests/ci/ci3-baseline.json` ci3 union by id (95 ids) | generated only |
| #658 | `2369ec80` | 2026-11-27T06:58Z | `AGENTS.md` | **`AGENTS.md`** hand-merged +4/-0 | needs review |
| #831 | `b76b5d30` | 2026-11-28T03:55Z | `server/app.ts` | **`server/app.ts`** hand-merged +111/-36 | needs review |
| #871 | `84a0d58e` | 2026-11-26T10:05Z | `tests/e2e/department-landing.e2e.mjs`, `web/app.js` | **`tests/e2e/department-landing.e2e.mjs`** hand-merged +4/-3; **`web/app.js`** hand-merged +32/-9 | needs review |
| #901 | `9f9d4470` | 2026-11-27T09:06Z | `docs/CODEMAP.md`, `tests/ci/ci3-baseline.json` | `docs/CODEMAP.md` CODEMAP; `tests/ci/ci3-baseline.json` ci3 union by id (96 ids) | generated only |
| #921 | `189960ad` | 2026-11-26T21:08Z | - | `docs/CODEMAP.md` CODEMAP | generated only |
| #921 | `fd2d2bbb` | 2026-11-26T22:00Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #926 | `b15a356d` | 2026-11-26T22:03Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #926 | `85c537de` | 2026-11-28T16:12Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #954 | `354afe66` | 2026-11-26T19:04Z | - | `docs/CODEMAP.md` CODEMAP | generated only |
| #954 | `e1d0c4f3` | 2026-11-26T21:07Z | - | `docs/CODEMAP.md` CODEMAP | generated only |
| #954 | `d0d11ea0` | 2026-11-26T22:02Z | `docs/CODEMAP.md` | `docs/CODEMAP.md` CODEMAP | generated only |
| #1225 | `8cb045ec` | 2026-11-28T12:43Z | `server/report-routes.ts` | **`server/report-routes.ts`** hand-merged +10/-4 | needs review |
| #1393 | `7684c375` | 2026-11-28T02:56Z | `tests/ci/ci3-baseline.json`, `tests/server/agent-platform.test.ts` | `server/ai/agents/registry.ts` = base side; `tests/ci/ci3-baseline.json` ci3 union by id (108 ids); `tests/server/agent-platform.test.ts` = base side | mechanical |

## C. The 11 rows that need a decision

Each item names the merge, the file and the size of the resolution relative to the branch side. `needs review` means the head contains content the verdict did not see; it does not say the content is wrong.

### #1225 - S4.15 supplier query limits (verdict 2026-11-28T04:27Z)
`8cb045ec` (28 Nov 12:43) merges base `165858b8`. `server/report-routes.ts` hand-merged +10/-4: the new export layer (#920, `server/export.ts`) is wired into `salesRows` (`cap` / `tooLarge` parameters, `exportRows` import). The export adaptation is new code after the verdict; ask for a fresh verdict or an explicit "carry the export adaptation" line.

### #369 - TR2a transfer contract schema (verdict 2026-11-26T17:03Z)
`1b95cfb0` (28 Nov 05:50) is the head itself: `server/contract-import-routes.ts` hand-merged +9/-16, and the merge commit edits three files: `server/transfer-contract-routes.ts` +13/-5, `tests/server/dmc-contract-amend.integration.test.ts` +4/-4, `tests/server/tr2b-transfer-contract-routes.test.ts` +10/-7. Code changes in the merge commit itself - largest carry gap in this table.

### #408 - S4.9 quote signing keys (verdict 2026-11-25T18:30Z)
`50334610` (27 Nov 23:00) merges base `1d24a985` (the #762 BRING-UP branch). `server/app.ts` hand-merged +112/-33. The PR is also `dirty` at the same file, so this resolution and the conflict are the same work.

### #517 - AI4 audit names the acting user (verdict 2026-11-23T09:28Z)
`2312f1b2` (24 Nov 18:24) takes base's one-line `error` field into the `owner-routes.ts` response (`...(result.error?{error:result.error}:{})`), +1/-1. Small, but it is a response-shape change: one line to confirm.

### #539 - HB-GRANT visibility (verdict 2026-11-23T03:27Z)
`9c54809f` (24 Nov 18:16) resolves `AGENTS.md` +12/-1 against the branch side. Not product code, but the rule file is shared with every worker, so confirm both sides survived. The PR is also `dirty`, which is why #542 stays blocked.

### #658 - S1-091/S1-092 tour voucher and supplier mail (verdict 2026-11-26T00:29Z)
`2369ec80` (27 Nov 06:58) resolves `AGENTS.md` +4/-0; the two earlier `tests/ci/ci3-baseline.json` conflicts on this branch are clean unions (93 and 95 ids). Only the rule-file hunk needs a look.

### #871 - CRM-UI-1 pipeline screen (verdict 2026-11-26T10:00Z)
`84a0d58e` (26 Nov 10:05) hand-merges `web/app.js` +32/-9 and `tests/e2e/department-landing.e2e.mjs` +4/-3. Real UI content after the verdict, and the exact-head `web` run is `cancelled`, so neither the carry nor the CI gate is proven at `11685285`.

### #389 - CRM3 UI reminder rules (no verdict)
`4324e544` (22 Nov 20:07) resolves `web/styles.css` +22/-5. There is no ACCEPTED / REJECTED / HOLD comment at all on this PR, so this is a first review, not a carry.

### #493 - AI2 assistant enablement with DMC quota (no verdict)
`bf665fb7` (22 Nov 12:42) renames the migration to `113_dmc_ai_settings.sql` and edits it +11/-0 inside the merge commit. No verdict exists; the migration content on the head is not the content anybody reviewed.

### #522 - AI5 conversation and tenant isolation (no verdict)
`03d19e93` (27 Nov 00:49) hand-merges `server/ai/owner-routes.ts` +1/-1; the other 11 merges on the branch are clean. No verdict exists on this head.

### #831 - S1-212 one stay limit (ACCEPTED, no sha, pinned at 2026-11-27T17:31Z)
`b76b5d30` (28 Nov 03:55) merges `d49a616c` and hand-merges `server/app.ts` +111/-36, so the head carries a large routed-file resolution the pinned verdict did not see.

## D. Rows that carry mechanically (23)

**identical (4):** #564, #846, #509, #792 - no merge after the reviewed point changed a single path.

**mechanical (19):** #233, #346, #459, #478, #537, #616, #921, #926, #1393, #422, #492, #506, #528, #621, #624, #648, #651, #901, #954. Every differing path is `docs/CODEMAP.md`, a `tests/ci/ci3-baseline.json` that keeps exactly the union of both parents' mutation ids, a file that is byte-equal to one parent, or the base's own diff applied. #492 is the extreme case: 16 merges, 6 baseline unions, nothing else.

## E. Limits

* `git merge-tree --write-tree` ran against the clone's object store (partial clone, blobs on demand); every parent, tree and blob for the 39 branches resolved locally, no fetch was needed during the run.
* Section-1 reviewed points come from the ledger's verdict sha. Section-4 `ACCEPTED` rows are date-pinned on committer date, which is off by one commit only if a commit date was rewritten; none was observed here (all 7 pinned to a commit that matches the ledger's "commits after verdict" count).
* A manual edit inside a merge that also conflicted shows up as `hand-merged`, not `post-merge-edit`; both classes are counted as `needs review`, so the split does not change any row's result.
* `mergeable_state` and the `server` / `web` conclusions are a snapshot at 19:38Z. `-` means the workflow did not run for that head (path filter), not a failure.
* This table proves merge mechanics and names what moved. It does not re-read the code, and it gives no verdicts: the tech lead confirms each carry.
