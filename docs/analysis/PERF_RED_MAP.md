# PERF RED MAP — PRs whose only red is the search p95 perf step

Task: #1168 (SERHAT lane, docs-only). Read-only CI survey; no workflow file, test or
server code changed.

- Data collected: 2026-11-26 23:30-23:44 UTC against base `a924b722`.
- Branch cut from the base head as it stood when the doc was written: `74a76a39`
  (base moved during the collection: #747 and friends merged).
- Path filter: `pull_request` runs of `bed4book-v1-server.yml`
  (workflow id `410298730`).
- Unit of truth: the `server` job's step
  **“Basic performance smoke test (search p95 must stay under 500 ms)”**
  (`.github/workflows/bed4book-v1-server.yml:219`), which runs
  `infra/scripts/perf-smoke.ts` on a throwaway `bed4book_perf` database
  (`:221-224`).

## 1. What “perf-only red” means here

A PR is counted only when **all** of the following hold:

1. its newest `server` job is `failure`;
2. every step before the perf step is `success` (so `npm run test:server` passed —
   the PR's own tests are green);
3. the failing step is the perf step;
4. the failure is a p95 verdict, i.e. the log prints
   `FAIL: search p95 above 500ms` (`infra/scripts/perf-smoke.ts:69`), or the run
   aborted on host load (see section 3).

Anything that fails earlier (`npm run test:server`, `CI policy contracts (tests/ci)`)
is **not** a perf red and is listed separately in section 5.

Method: `GET /actions/workflows/410298730/runs` → per run
`GET /actions/runs/{id}/jobs` → per job `GET /actions/jobs/{id}/logs`, then
`git grep`/regex over the log text. 29 red `server` rows were fetched; 29/29 logs
parsed. No workflow was re-run and nothing was pushed to any PR branch.

## 2. Result — 18 PRs

17 of them fail on a measured p95; #1040 aborts before measuring (section 3).

Threshold is 500 ms. “Margin” is p95 − 500.

| PR | lane (head branch) | run | attempt | failed step | search p95 | booking p95 | runner | tests | head | mergeable |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| #713 | `test/s1-070-073-marketplace-privacy` | 45752538222 | 2 | perf smoke | 754.1 ms (+254.1) | 363.3 ms | kosker-2 | pass | `ab9a8140` | UNKNOWN |
| #1128 | `feature/trf-scope-1` | 45895716761 | 2 | perf smoke | 696.8 ms (+196.8) | 288.2 ms | kosker-3 | pass | `fb8f261d` | MERGEABLE |
| #1137 | `feature/crm5-alerts` | 45905136273 | 1 | perf smoke | 692.3 ms (+192.3) | 222.7 ms | kosker-10 | pass | `103a674e` | MERGEABLE |
| #928 | `feature/otp-1-email` | 45902276998 | 1 | perf smoke | 690.2 ms (+190.2) | 414.2 ms | kosker | pass | `e4487a98` | UNKNOWN |
| #1019 | `feature/trf-cancel-1` | 45901439918 | 1 | perf smoke | 667.0 ms (+167.0) | 449.2 ms | kosker | pass | `a9ff5f87` | CONFLICTING |
| #926 | `test/s1-180-181-customer-360-coverage` | 45902291623 | 1 | perf smoke | 663.5 ms (+163.5) | 224.3 ms | kosker-8 | pass | `b15a356d` | UNKNOWN |
| #616 | `test/rr7-email-only-reminders` | 45874822216 | 1 | perf smoke | 623.9 ms (+123.9) | 191.6 ms | kosker-10 | pass | `cfc56140` | UNKNOWN |
| #564 | `feature/ag8-4care-a` (parked: agent autonomy) | 45804147499 | 1 | perf smoke | 608.9 ms (+108.9) | 338.7 ms | kosker-9 | pass | `39b15dbc` | UNKNOWN |
| #922 | `feature/crm-opp-value` | 45902325779 | 1 | perf smoke | 596.8 ms (+96.8) | 167.7 ms | kosker-2 | pass | `21cc2ee8` | UNKNOWN |
| #999 | `feature/dept-mon-1` | 45901900576 | 1 | perf smoke | 580.6 ms (+80.6) | 164.8 ms | kosker-8 | pass | `153724ac` | UNKNOWN |
| #1001 | `fix/crm-module-template` | 45902029750 | 1 | perf smoke | 567.5 ms (+67.5) | 130.7 ms | kosker-2 | pass | `5c27530e` | UNKNOWN |
| #917 | `feature/voucher-i18n` | 45902350913 | 1 | perf smoke | 562.1 ms (+62.1) | 202.1 ms | kosker-7 | pass | `c05a62ea` | UNKNOWN |
| #941 | `ci/zero-skip-gate` | 45902251135 | 1 | perf smoke | 554.3 ms (+54.3) | 193.5 ms | kosker-4 | pass | `84c90742` | UNKNOWN |
| #774 | `feature/dash-1-summary` | 45860783628 | 1 | perf smoke | 552.2 ms (+52.2) | 232.4 ms | kosker-6 | pass | `5cd05bac` | UNKNOWN |
| #1058 | `fix/trf-fx-1` | 45901416264 | 1 | perf smoke | 550.0 ms (+50.0) | 230.9 ms | kosker-4 | pass | `2a95dc18` | CONFLICTING |
| #1046 | `feature/ops-dept-2-gates` | 45903268787 | 1 | perf smoke | 547.2 ms (+47.2) | 205.8 ms | kosker-4 | pass | `4aea8390` | MERGEABLE |
| #932 | `feature/2fa-all-trusted-device` | 45903257393 | 1 | perf smoke | 503.7 ms (+3.7) | 251.3 ms | kosker-3 | pass | `cc6ac54c` | MERGEABLE |
| #1040 | `ci/perf-host-isolation` | 45900974620 | 1 | perf smoke | **not measured** | — | kosker-10 | pass | `bfe1f23f` | CONFLICTING |

Notes on the lanes: every PR in the repository is authored by one account
(`kosker-07`), so the lane column is the head-branch prefix
(`feature/`, `fix/`, `test/`, `ci/`), not the author. #564 is 4CARE / agent
autonomy, which V1 FOCUS parks — it should not be merged for M1 regardless of
its CI colour. 4 of 18 are now MERGEABLE (#932, #1046, #1128, #1137), 2 CONFLICTING
(#1019, #1040), the rest are still UNKNOWN (GitHub had not finished computing).

Distribution of the 17 measured values: min 503.7, median **596.8**, max 754.1 ms.
14 of 17 exceed 550 ms; 6 exceed 650 ms. The smallest miss is #932 at +3.7 ms.

## 3. The one case that is not a p95 verdict — #1040

`ci/perf-host-isolation` adds a load guard to the workflow and its own run tripped it
(`:231` `cpus=$(nproc)`, `:235` the message):

```
perf-host: 1-min load 31.00-34.95, 16 CPUs  (11 probes, 22:25:36-22:27:56Z)
HOST BUSY: 1-min load average 31.00 >= nproc 16 after 15 min; perf not measured
```

So #1040's red is “no measurement happened”, not “too slow”. The guard does **not**
exist at base: `grep -n "nproc\|HOST BUSY" .github/workflows/*.yml` at `a924b722`
and at `74a76a39` returns nothing; `git grep -l "HOST BUSY"` finds the string only on
#1040's own branch. It is therefore a proposal, and its red says the self-hosted pool
was at ~2x oversubscription while it probed.

## 4. Base pushes are green — the same measurement, on a much quieter host

Base branch `claude/clever-thompson-awnwcc`, `push` runs of the same workflow,
last 7 days (since 2026-11-19T23:00Z): **66 runs with a perf step, 43 with a
measured p95**.

| metric | value |
| --- | --- |
| measured runs | 43 of 66 |
| min | 111.0 ms |
| median | **165.3 ms** |
| max | 666.5 ms |
| over 400 ms | 3 |
| over 500 ms (i.e. the step failed) | 1 (`558ab9d0`, run 45662376446, attempt 2) |

Recent base points (search p95 / booking p95): `bef382fb` 139.6/62.1 (26 Nov 13:37),
`93b06085` 475.4/158.1 (26 Nov 08:42, success), `40e3fecb` 169.0/48.4 (26 Nov 04:40),
`86bb4331` 244.7/57.8 (25 Nov 21:39), `55424fb5` 180.1/73.7 (25 Nov 19:34),
`0f90cd28` 155.1/47.8 (25 Nov 18:44). The other two >400 ms points are
`4d8218c7` 470.1 (24 Nov 23:10, success) and `558ab9d0` 666.5 (25 Nov 17:13,
**failed**) — so base itself can go red on this step under load, roughly once in 43.

## 5. Not perf-only — 11 red `server` rows for contrast

| PR | run | attempt | first failing step | class |
| --- | --- | --- | --- | --- |
| #503 | 45910053224 | 1 | CI policy contracts (tests/ci, no database) | policy |
| #778 | 45865736073 | 2 | CI policy contracts (tests/ci, no database) | policy |
| #959 | 45901729367 | 1 | CI policy contracts (tests/ci, no database) | policy |
| #339 | 44957000166 | 1 | Run npm run test:server | tests |
| #431 | 44985614374 | 2 | Run npm run test:server | tests |
| #497 | 45077327441 | 2 | Run npm run test:server | tests |
| #522 | 45092349119 | 1 | Run npm run test:server | tests |
| #544 | 45109931620 | 1 | Run npm run test:server | tests |
| #586 | 45346401881 | 1 | Run npm run test:server | tests |
| #617 | 45338707511 | 1 | Run npm run test:server | tests |
| #634 | 45451348953 | 1 | Run npm run test:server | tests |

The perf step never ran in these, so they cannot be classified as perf reds. The
old ones (#339-#634, Sep-Oct heads) are also stale against the current base.

## 6. Reading this map

- A perf-only red is **not evidence about the PR's diff**. The step seeds a throwaway
  `bed4book_perf` database (`:221-223`) and measures 200 searches at concurrency 10
  (`infra/scripts/perf-smoke.ts:10`); no PR test data survives into it.
- The gap between PR runs (median 596.8 ms) and base push runs (median 165.3 ms) is
  ~3.6x on the same script and the same threshold. The PR runs land on the shared
  `kosker` self-hosted pool (runner names seen in this sample: `kosker`, `kosker-2`..`kosker-10`,
  `kosker-17`, `kosker-18`) while many PR jobs run at once; base pushes are
  quieter. #1040's guard exists precisely because of this, and it observed load 31
  on 16 CPUs.
- Consequence for the M1 deadline: re-running the `server` job is the cheapest way to
  turn a perf-only red green, and several PRs would flip on a quiet host (#932 missed
  by 3.7 ms). A worker in this lane must not re-run or merge — this map is the input
  for that decision, not the decision.
- The 17 measured values are all *worse* than the base median by a wide margin, but
  none of them are reproducible from the PR diff alone, so this map does not claim any
  of them is a regression. To claim one, compare the same PR at an older head on a run
  whose host was not loaded, or run `perf-smoke.ts` locally as
  `infra/scripts/perf-booking-p95.ts` documents (throwaway DB, never `bed4book_test_d`).

## 7. Evidence index

| what | where |
| --- | --- |
| workflow / step | `.github/workflows/bed4book-v1-server.yml:219` (perf), `:226` host snapshot |
| script + threshold | `infra/scripts/perf-smoke.ts:10-11` (200 searches, concurrency 10, limit 500 ms), `:69` (FAIL line) |
| one example red log | job `140194021799` — https://github.com/kosker-07/Book4me/actions/runs/45903257393/job/140194021799 (#932, 503.7 ms) |
| host-guard proposal | PR #1040, `.github/workflows/bed4book-v1-server.yml:231`/`:235` on `ci/perf-host-isolation` |
| base green sample | run 45756750260 family; `bef382fb` 139.6 ms (26 Nov 13:37Z) |
| spec clause | Technical Specification §8 criterion 5 (“temel performans testleri”), quoted in `perf-smoke.ts:1` |

Reproduce: for a PR, `gh api repos/kosker-07/Book4me/actions/runs/<run>/jobs` →
take the `server` job → read the perf step's `conclusion` and the log's
`search (...) p95=` line. Filters used here: `?filter=latest` so a re-run does not
duplicate rows, `per_page=100` so the job list is not truncated at 30.
