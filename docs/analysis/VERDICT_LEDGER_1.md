# VERDICT LEDGER 1 - code PRs whose `[CLAUDE]` verdict is older than the head, or absent

Task: #1501. Lane: SERHAT (docs/analysis only). Measured 2026-11-28 19:20 UTC at repo base `1e7b75b4`.
Base worked from: `docs/status/M1_TRIAGE_8.md` (#1498, base `1e7b75b4`) sections "verdict older than the head" and "no verdict".

## How this table was built (no new verdicts, no code reading)

* Row set: the 73 open **code** PRs listed in `M1_TRIAGE_8` as having a verdict older than the head, or no verdict. Docs-only PRs were dropped before this task started (73 code rows remain here).
* Verdict: the newest PR comment whose first 400 characters match `ACCEPTED` / `REJECTED` / `HOLD` (GraphQL `comments(last: 8)` plus a REST comment read per PR). `none` = no such comment.
* Verdict sha: the first 7-40 hex token in that comment, preferring a token after `@` or `at`. Verdicts that name no sha are counted separately, not guessed.
* Head: `headRefOid` read today. A row is in this ledger only when `head` does not start with the verdict sha.
* Delta class: `git log`-equivalent over `GET /repos/.../pulls/<n>/commits` (the branch's own commit list, so base commits do not leak in). Every commit after the verdict sha is split by parent count:
  * **merge-only** - only merge commits after the verdict sha (the author merged base in). Nothing the reviewer has not seen.
  * **new commits** - at least one single-parent commit after the verdict sha. Needs a re-review.
  * **no verdict sha** - the verdict exists but names no sha, so no delta can be computed from it.
  Per-commit files and `+/-` come from `GET /repos/.../commits/<sha>`; no file contents were read.
* Exact-head CI: check runs named exactly `server` and `web` at `commits/<head>/check-runs?filter=latest`. `-` means the workflow did not run for that head (UI-only or docs-only path filter).
* `mergeable_state` is GitHub's cached value at read time.
* Order: #1196 section 3 / #1413 merge-list order first (17 named items), then the rest by PR number. The UI line is not re-sorted separately here; the merge list already carries it.

## Summary

| class | rows |
|---|---|
| merge-only after the verdict (ACCEPTED 32) | 32 |
| merge-only after the verdict (HOLD / REJECTED - carry does NOT apply) | 9 |
| new commits after the verdict | 11 |
| verdict names no sha | 21 |
| **total** | **73** |

Read this way: 32 ACCEPTED rows can be treated as "ACCEPTED carries" without a second review (base merge only); the 11 `new commits` rows are the real re-review queue; the 9 HOLD/REJECTED merge-only rows are still open rejections because no fix was pushed; the 21 no-sha rows need a fresh verdict on the current head, not a delta check.

The merge-list order does not change because of this table. It only says which items the train can take as "ACCEPTED carries" and which need a reviewer first.

## 1. merge-only after the verdict - ACCEPTED (32)

| # | order | verdict | verdict sha | head | commits after verdict | touches | exact-head server / web | mergeable_state | what moved since the verdict |
|---|---|---|---|---|---|---|---|---|---|
| #1225 | 13 | ACCEPTED | `147fbbac` | `8cb045ec` | 1 | — | success / success | clean | 1 merge commit(s), 0 new |
| #233 | rest by # | ACCEPTED | `370f7a9f` | `877111e0` | 1 | — | success / success | clean | 1 merge commit(s), 0 new |
| #346 | rest by # | ACCEPTED | `b496504` | `f449c5ae` | 6 | — | success / success | dirty | 6 merge commit(s), 0 new |
| #369 | rest by # | ACCEPTED | `e75b5f2b` | `1b95cfb0` | 2 | — | success / success | clean | 2 merge commit(s), 0 new |
| #408 | rest by # | ACCEPTED | `fe4bdb8` | `50334610` | 6 | — | success / success | dirty | 6 merge commit(s), 0 new |
| #438 | rest by # | ACCEPTED | `6e1fb374` | `2f01b773` | 1 | — | success / success | clean | 1 merge commit(s), 0 new |
| #447 | rest by # | ACCEPTED | `84f2c09` | `1e387cef` | 6 | — | success / success | clean | 6 merge commit(s), 0 new |
| #459 | rest by # | ACCEPTED | `95cd5d3` | `d4c23190` | 1 | — | success / success | dirty | 1 merge commit(s), 0 new |
| #478 | rest by # | ACCEPTED | `2d29ff39` | `d0c94d2c` | 3 | — | success / success | dirty | 3 merge commit(s), 0 new |
| #491 | rest by # | ACCEPTED | `0b0c19e` | `a6b5da11` | 3 | — | success / - | clean | 3 merge commit(s), 0 new |
| #517 | rest by # | ACCEPTED | `86b8de1` | `2312f1b2` | 1 | — | success / success | clean | 1 merge commit(s), 0 new |
| #537 | rest by # | ACCEPTED | `cf23fed` | `0e00f477` | 3 | — | success / success | dirty | 3 merge commit(s), 0 new |
| #539 | rest by # | ACCEPTED | `7b04c46` | `9c54809f` | 1 | — | success / success | dirty | 1 merge commit(s), 0 new |
| #564 | rest by # | ACCEPTED | `ebc94e8` | `39b15dbc` | 1 | — | failure / success | unstable | 1 merge commit(s), 0 new |
| #602 | rest by # | ACCEPTED | `c15bd530` | `4315982b` | 2 | — | success / success | clean | 2 merge commit(s), 0 new |
| #616 | rest by # | ACCEPTED | `787c3ca` | `cfc56140` | 3 | — | failure / - | dirty | 3 merge commit(s), 0 new |
| #625 | rest by # | ACCEPTED | `b8f37a0` | `d4a4127a` | 3 | — | success / - | clean | 3 merge commit(s), 0 new |
| #638 | rest by # | ACCEPTED | `c7589c4` | `fd917036` | 2 | — | success / success | clean | 2 merge commit(s), 0 new |
| #642 | rest by # | ACCEPTED | `78839c0` | `b23d6bdd` | 2 | — | success / - | clean | 2 merge commit(s), 0 new |
| #658 | rest by # | ACCEPTED | `5247c1f` | `4e887098` | 6 | — | success / - | dirty | 6 merge commit(s), 0 new |
| #707 | rest by # | ACCEPTED | `3f5ead7` | `b1997d9f` | 4 | — | success / success | clean | 4 merge commit(s), 0 new |
| #710 | rest by # | ACCEPTED | `0b93da5` | `755fc3f3` | 1 | — | success / success | clean | 1 merge commit(s), 0 new |
| #748 | rest by # | ACCEPTED | `0a7b3c1` | `5febcee2` | 4 | — | success / - | clean | 4 merge commit(s), 0 new |
| #846 | rest by # | ACCEPTED | `f44bf089` | `44b9a48e` | 1 | — | success / success | dirty | 1 merge commit(s), 0 new |
| #871 | rest by # | ACCEPTED | `a561998` | `11685285` | 4 | — | - / success | clean | 4 merge commit(s), 0 new |
| #907 | rest by # | ACCEPTED | `21274dd5` | `87666089` | 2 | — | success / - | clean | 2 merge commit(s), 0 new |
| #917 | rest by # | ACCEPTED | `56b1c6a5` | `d9b7b27e` | 5 | — | success / success | clean | 5 merge commit(s), 0 new |
| #921 | rest by # | ACCEPTED | `1959aac4` | `fd2d2bbb` | 4 | — | success / - | dirty | 4 merge commit(s), 0 new |
| #926 | rest by # | ACCEPTED | `a798d67b` | `85c537de` | 2 | — | success / success | dirty | 2 merge commit(s), 0 new |
| #1093 | rest by # | ACCEPTED | `3cbd5210` | `abed8b1a` | 1 | — | success / success | clean | 1 merge commit(s), 0 new |
| #1261 | rest by # | ACCEPTED | `ad5d93cf` | `3f8bd108` | 4 | — | success / success | clean | 4 merge commit(s), 0 new |
| #1393 | rest by # | ACCEPTED | `e03f10e3` | `be502c16` | 2 | — | success / success | clean | 2 merge commit(s), 0 new |

## 2. merge-only after the verdict - HOLD or REJECTED (9)

| # | order | verdict | verdict sha | head | commits after verdict | touches | exact-head server / web | mergeable_state | what moved since the verdict |
|---|---|---|---|---|---|---|---|---|---|
| #605 | rest by # | HOLD | `825a6f1e` | `4afd31e0` | 5 | — | success / success | clean | 5 merge commit(s), 0 new |
| #608 | rest by # | HOLD | `0db3e525` | `13b75eb6` | 4 | — | success / success | dirty | 4 merge commit(s), 0 new |
| #611 | rest by # | HOLD | `b6cfba91` | `a0def960` | 3 | — | success / success | dirty | 3 merge commit(s), 0 new |
| #614 | rest by # | HOLD | `56e2bd86` | `554a3270` | 5 | — | success / success | dirty | 5 merge commit(s), 0 new |
| #615 | rest by # | HOLD | `c67c02f` | `a9f20a64` | 2 | — | success / success | clean | 2 merge commit(s), 0 new |
| #631 | rest by # | HOLD | `445d41a0` | `bf58a6ef` | 5 | — | success / failure | dirty | 5 merge commit(s), 0 new |
| #678 | rest by # | HOLD | `b358450` | `aa5fc91c` | 3 | — | success / - | clean | 3 merge commit(s), 0 new |
| #922 | rest by # | REJECTED | `a5291ed9` | `21cc2ee8` | 4 | — | failure / success | dirty | 4 merge commit(s), 0 new |
| #936 | rest by # | REJECTED | `3a097184` | `a466d28e` | 4 | — | success / success | dirty | 4 merge commit(s), 0 new |

The verdict still stands: the only thing this branch gained is a base merge. No reviewer action was taken by this task.

## 3. new commits after the verdict (11)

| # | order | verdict | verdict sha | head | commits after verdict | touches | exact-head server / web | mergeable_state | what moved since the verdict |
|---|---|---|---|---|---|---|---|---|---|
| #217 | rest by # | ACCEPTED | `0dd9881d` | `00f2e87d` | 13 | product code | success / success | dirty | `d8f6a6d` S1.2b: red tests for flexDays date options on sear — tests/server/search-flex-dates.integration.test.ts +163/-0; `446e23c` feat(search): flexDays 0..3 date options on POST / — server/app.ts, server/search-flex.ts +187/-85; `d12c471` fix(search): the flex window answers the same loca — server/app.ts, server/search-flex.ts +19/-8; (+4 more); 6 base merge(s) |
| #500 | rest by # | ACCEPTED | `a407964` | `c2207fb7` | 6 | CI/tooling | success / success | dirty | `882ad4f` fix(ci): keep generated CODEMAP under the 150 KB g — docs/CODEMAP.md, tools/codemap.mjs +151/-235; 5 base merge(s) |
| #503 | rest by # | ACCEPTED | `e7c3aef` | `7a866fae` | 6 | CI/tooling | success / success | dirty | `1633e56` fix(ci): keep generated CODEMAP under the 150 KB g — docs/CODEMAP.md, tools/codemap.mjs +185/-235; 5 base merge(s) |
| #671 | rest by # | ACCEPTED | `a51d7758` | `77c656af` | 3 | CI/tooling | success / success | dirty | `08591ca` docs(codemap): regenerate after base 9a92bed2 merg — docs/CODEMAP.md +86/-36; 2 base merge(s) |
| #676 | rest by # | ACCEPTED | `15eaf9b` | `3213f7a1` | 7 | product code | success / success | clean | `9095690` fix(ci3): align M40/M71 frozen baseline with merge — no file detail +0/-0; `17ceccc` S1-035: serialize credit-group bookings with an ad — server/app.ts +8/-1; `3213f7a` S1-035: queue credit-group bookings in-process ins — server/app.ts +20/-10; 4 base merge(s) |
| #713 | rest by # | ACCEPTED | `cc564ed` | `f3840b13` | 4 | CI/tooling | success / - | clean | `f3840b1` Drop stray node_modules .gitignore line after base — .gitignore +0/-1; 3 base merge(s) |
| #774 | rest by # | ACCEPTED | `90ec20bc` | `8548788b` | 8 | CI/tooling | success / success | clean | `617f02b` chore(codemap): take base docs/CODEMAP.md (generat — docs/CODEMAP.md +39/-55; 7 base merge(s) |
| #780 | rest by # | ACCEPTED | `9e7b8ad4` | `cc8ac042` | 2 | tests | success / - | dirty | `cc8ac04` test(s1-004): seed platform owner and DMC-owned su — tests/server/s1-004-file-brand.integration.test.ts +11/-2; 1 base merge(s) |
| #818 | rest by # | ACCEPTED | `bcc27213` | `6dcfae11` | 2 | tests | success / - | clean | `6dcfae1` Test S1-001: follow current credit-approvals gate  — .gitignore, tests/server/s1-001-panel-isolation.integration.test.ts +15/-4; 1 base merge(s) |
| #937 | rest by # | REJECTED | `3757a6e6` | `0ecdf693` | 8 | product code | success / success | dirty | `22d8e48` fix(dmc): own-domain review fixes — case-insensiti — server/migrations/151_dmc_own_domain.sql, server/onboarding-routes.ts +148/-25; 7 base merge(s) |
| #941 | rest by # | ACCEPTED | `e58d0b5d` | `84c90742` | 4 | CI/tooling | failure / success | dirty | `1994706` Run zero-skip gate tests in CI and sum TAP summari — no file detail +0/-0; 3 base merge(s) |

`touches` splits the 11 rows by what the new commits actually touch. Only **3** carry product code (#217, #676, #937). 6 are CI / CODEMAP / .gitignore hygiene (#500, #503, #671, #713, #774, #941) and 2 are test-only (#780, #818). A delta that only regenerates `docs/CODEMAP.md` does not change what the reviewer approved, but it is still a new commit, so this table lists it rather than hiding it.

## 4. verdict names no sha (21)

| # | order | verdict | verdict sha | head | commits after verdict | touches | exact-head server / web | mergeable_state | what moved since the verdict |
|---|---|---|---|---|---|---|---|---|---|
| #315 | rest by # | none | `—` | `44658edb` | 2 | — | success / success | dirty | 2 commit(s) on the branch (2 non-merge); the verdict names no sha |
| #389 | rest by # | none | `—` | `59d85c3c` | 4 | — | - / success | dirty | 4 commit(s) on the branch (3 non-merge); the verdict names no sha |
| #404 | rest by # | ACCEPTED | `—` | `4a022dfc` | 4 | — | - / success | dirty | 4 commit(s) on the branch (3 non-merge); the verdict names no sha |
| #419 | rest by # | ACCEPTED | `—` | `b1a223b8` | 4 | — | - / success | dirty | 4 commit(s) on the branch (4 non-merge); the verdict names no sha |
| #422 | rest by # | none | `—` | `e0316a13` | 3 | — | success / - | clean | 3 commit(s) on the branch (2 non-merge); the verdict names no sha |
| #444 | rest by # | ACCEPTED | `—` | `d47e9f23` | 16 | — | success / success | clean | 16 commit(s) on the branch (6 non-merge); the verdict names no sha |
| #492 | rest by # | none | `—` | `b0f36275` | 28 | — | success / success | dirty | 28 commit(s) on the branch (12 non-merge); the verdict names no sha |
| #493 | rest by # | none | `—` | `a001b0c5` | 7 | — | success / success | clean | 7 commit(s) on the branch (5 non-merge); the verdict names no sha |
| #506 | rest by # | none | `—` | `224b566e` | 11 | — | success / success | dirty | 11 commit(s) on the branch (9 non-merge); the verdict names no sha |
| #509 | rest by # | none | `—` | `a00e16ad` | 20 | — | success / success | dirty | 20 commit(s) on the branch (18 non-merge); the verdict names no sha |
| #522 | rest by # | none | `—` | `8ad9454f` | 19 | — | success / success | dirty | 19 commit(s) on the branch (7 non-merge); the verdict names no sha |
| #528 | rest by # | none | `—` | `97963266` | 8 | — | success / success | clean | 8 commit(s) on the branch (4 non-merge); the verdict names no sha |
| #544 | rest by # | none | `—` | `eadf9736` | 2 | — | cancelled / success | unstable | 2 commit(s) on the branch (2 non-merge); the verdict names no sha |
| #621 | rest by # | ACCEPTED | `—` | `25323142` | 4 | — | success / success | dirty | 4 commit(s) on the branch (1 non-merge); the verdict names no sha |
| #624 | rest by # | none | `—` | `5537841f` | 11 | — | success / success | dirty | 11 commit(s) on the branch (6 non-merge); the verdict names no sha |
| #648 | rest by # | none | `—` | `4eb36b0d` | 5 | — | success / - | dirty | 5 commit(s) on the branch (3 non-merge); the verdict names no sha |
| #651 | rest by # | none | `—` | `ecf09ace` | 8 | — | success / success | dirty | 8 commit(s) on the branch (4 non-merge); the verdict names no sha |
| #792 | rest by # | ACCEPTED | `—` | `380f6d85` | 12 | — | success / success | dirty | 12 commit(s) on the branch (5 non-merge); the verdict names no sha |
| #831 | rest by # | ACCEPTED | `—` | `58fd3b10` | 9 | — | success / success | clean | 9 commit(s) on the branch (4 non-merge); the verdict names no sha |
| #901 | rest by # | ACCEPTED | `—` | `a080aeb0` | 12 | — | success / success | clean | 12 commit(s) on the branch (7 non-merge); the verdict names no sha |
| #954 | rest by # | none | `—` | `d0d11ea0` | 5 | — | success / - | dirty | 5 commit(s) on the branch (2 non-merge); the verdict names no sha |

For these the delta cannot be bounded from the verdict text. The honest next step is one fresh verdict at the head sha shown; this task does not give it.

## 5. Limits of this table

* The verdict is a comment, not a formal review. A `[CHATGPT][VERIFY]` line that repeats the same word without a sha is counted as "no verdict sha" even when the reviewer did look at the head.
* `mergeable_state` moves; `dirty` can appear or clear between two reads without any commit on the branch.
* `server` / `web` at the head is a workflow conclusion, not a test count. A `cancelled` or `-` value says nothing about the code.
* Commits after a squash-merge or a rebase rewrite are not visible as a delta: the verdict sha disappears from the branch and the row falls into `no verdict sha` only if the comment truly has no sha - otherwise the sha is unresolved and the row would show as "baseline not in PR" (0 rows today).
* No PR was merged, relabelled or given a verdict by this task; the only artifact is this document. Branch: `docs/verdict-ledger-1`.
