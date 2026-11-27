# PERF-P95-LOAD-2 — does the search perf p95 track runner-pool load?

Task: #1355 (PERF-P95-LOAD-2), lane Serhat (docs only).
Input for: SEARCH-PERF-1 #1312 / PR #1333.

## Data and method (no invented numbers)

- **Window:** the 30 most recent `bed4book-v1-server` runs whose event time falls between
  2026-11-27T19:07Z and 2026-11-27T22:12Z (base pushes + pull_request runs), read from the
  Actions API on 2026-11-27 around 22:20Z.
- **Source per row:** every run links its workflow run. The `perf-host: 1-min load` value and the
  `search (10 concurrent, …) n=200 p50/p95/max` line are copied verbatim from that run's
  "Basic performance smoke test" job log.
- **Idle guard:** the workflow polls `perf-host: 1-min load` and only measures once the 1-min load
  drops below `nproc` (16 on every host). `waits` in the table is how many polls that took. If the
  load never drops below `nproc` within 15 min, the step prints
  `HOST BUSY … perf not measured` and produces **no** p95 verdict. (That literal string also appears
  in the echoed step script, so a naive log grep reports "HOST BUSY" on every run; the verdicts below
  come from the `PASS:`/`FAIL:` lines, not from the echoed script.)
- **jobs in flight:** jobs of the 71 sampled runs whose `started_at`/`completed_at` window contains the
  measurement timestamp. It is a **lower bound** on pool-wide concurrency (only sampled runs count).
- **Not measured:** 11 of 30 runs never reached the perf step because the server job failed earlier
  (CI policy contracts, `npm run test:server`, `actions/setup-node`). They are listed as
  "not measured" with the failing step and are **excluded** from every statistic below.
- **Threshold:** search p95 must stay under 500 ms (`infra/scripts/perf-smoke.ts`).

## The 30 runs

| # | run | head | event / branch | started (UTC) | loaded guard | load at measure (waits) | jobs in flight | p50 | p95 | max | verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | [46075178030](https://github.com/kosker-07/Book4me/actions/runs/46075178030) | `6ac1973c` | pull_request / `feature/trf-sale-1` | 22:12:22 | - | - | - | - | - | - | not measured (CI policy contracts (tests/ci, no database)) |
| 2 | [46073055631](https://github.com/kosker-07/Book4me/actions/runs/46073055631) | `185178e4` | pull_request / `feature/trf-sale-1` | 21:52:16 | - | - | - | - | - | - | not measured (CI policy contracts (tests/ci, no database)) |
| 3 | [46072390414](https://github.com/kosker-07/Book4me/actions/runs/46072390414) | `b200a0df` | pull_request / `feature/ops-dept-2-gates` | 21:45:54 | yes | 10.41 (1) | 3 | 183.3 | 243.6 | 343.1 | PASS |
| 4 | [46072385052](https://github.com/kosker-07/Book4me/actions/runs/46072385052) | `f55e99f9` | pull_request / `feature/ops-dept-1-permissions` | 21:45:51 | yes | 10.12 (1) | 3 | 207.0 | 285.7 | 333.8 | PASS |
| 5 | [46068826274](https://github.com/kosker-07/Book4me/actions/runs/46068826274) | `188e6c5f` | pull_request / `ci/codemap-compact` | 21:13:01 | yes | 15.01 (1) | 5 | 188.1 | 422.2 | 513.3 | PASS |
| 6 | [46068480700](https://github.com/kosker-07/Book4me/actions/runs/46068480700) | `2938f05d` | pull_request / `feature/2fa-all-trusted-device` | 21:09:58 | no (older workflow) | - | 6 | 178.6 | 318.0 | 369.6 | PASS |
| 7 | [46068099134](https://github.com/kosker-07/Book4me/actions/runs/46068099134) | `6d790f8b` | pull_request / `feature/markup-1-customer-markup` | 21:06:32 | yes | 15.50 (1) | 5 | 179.0 | 278.9 | 307.8 | PASS |
| 8 | [46068003218](https://github.com/kosker-07/Book4me/actions/runs/46068003218) | `064fd9ba` | pull_request / `feat/list-filter-api-1` | 21:05:39 | yes | 15.71 (1) | 10 | 316.6 | 459.1 | 884.3 | PASS |
| 9 | [46067090910](https://github.com/kosker-07/Book4me/actions/runs/46067090910) | `13e18593` | pull_request / `feature/resale-seal-1` | 20:57:30 | yes | 14.34 (1) | 10 | 284.9 | 413.0 | 560.6 | PASS |
| 10 | [46066614399](https://github.com/kosker-07/Book4me/actions/runs/46066614399) | `65f19cd0` | pull_request / `feature/ai-pkg-meter-1` | 20:53:03 | - | - | - | - | - | - | not measured (CI policy contracts (tests/ci, no database)) |
| 11 | [46066525059](https://github.com/kosker-07/Book4me/actions/runs/46066525059) | `669fc5fd` | pull_request / `feature/assist-tenant-1` | 20:52:12 | yes | 15.29 (9) | 10 | 248.6 | 400.5 | 569.9 | PASS |
| 12 | [46066070885](https://github.com/kosker-07/Book4me/actions/runs/46066070885) | `eb979147` | pull_request / `feature/assist-tenant-1` | 20:48:02 | - | - | - | - | - | - | not measured (Run npm run test:server) |
| 13 | [46065921357](https://github.com/kosker-07/Book4me/actions/runs/46065921357) | `640f32eb` | pull_request / `feature/query-limit-1` | 20:46:41 | yes | 15.13 (30) | 4 | 247.1 | 366.5 | 574.2 | PASS |
| 14 | [46065239664](https://github.com/kosker-07/Book4me/actions/runs/46065239664) | `84e6d0a1` | pull_request / `feature/ai-router-1` | 20:40:34 | yes | 15.90 (49) | 6 | 193.1 | 307.9 | 477.4 | PASS |
| 15 | [46063279441](https://github.com/kosker-07/Book4me/actions/runs/46063279441) | `8ded9a7e` | pull_request / `feature/tour-1` | 20:23:15 | - | - | - | - | - | - | not measured (CI policy contracts (tests/ci, no database)) |
| 16 | [46063208029](https://github.com/kosker-07/Book4me/actions/runs/46063208029) | `598815f8` | pull_request / `feature/tour-1` | 20:22:37 | - | - | - | - | - | - | not measured (Run actions/setup-node@v4) |
| 17 | [46062290694](https://github.com/kosker-07/Book4me/actions/runs/46062290694) | `8f48027b` | pull_request / `ci/codemap-compact` | 20:14:44 | yes | 15.58 (16) | 6 | 244.7 | 368.1 | 630.5 | PASS |
| 18 | [46061834629](https://github.com/kosker-07/Book4me/actions/runs/46061834629) | `03a60f60` | pull_request / `perf/search-perf-1` | 20:10:51 | - | - | - | - | - | - | not measured (CI policy contracts (tests/ci, no database)) |
| 19 | [46060744995](https://github.com/kosker-07/Book4me/actions/runs/46060744995) | `d90b45bf` | pull_request / `feature/list-filter-api-2` | 20:01:32 | yes | 8.76 (1) | 3 | 156.6 | 234.0 | 291.8 | PASS |
| 20 | [46058682715](https://github.com/kosker-07/Book4me/actions/runs/46058682715) | `a6d95f0e` | pull_request / `feature/list-filter-api-2` | 19:43:28 | - | - | - | - | - | - | not measured (Run npm run test:server) |
| 21 | [46057877167](https://github.com/kosker-07/Book4me/actions/runs/46057877167) | `c06ca1ae` | pull_request / `ui/claude-pc-r3-tables` | 19:36:21 | yes | 6.28 (1) | 1 | 156.7 | 214.2 | 361.9 | PASS |
| 22 | [46057358291](https://github.com/kosker-07/Book4me/actions/runs/46057358291) | `b53da527` | push / `claude/clever-thompson-awnwcc` | 19:31:59 | yes | 14.49 (42) | 3 | 343.6 | 543.0 | 864.4 | **FAIL** |
| 23 | [46056810435](https://github.com/kosker-07/Book4me/actions/runs/46056810435) | `dad0de80` | pull_request / `feature/trf-sale-1` | 19:27:20 | - | - | - | - | - | - | not measured (CI policy contracts (tests/ci, no database)) |
| 24 | [46056712255](https://github.com/kosker-07/Book4me/actions/runs/46056712255) | `4bd6e3fd` | pull_request / `feature/ops-dept-2-gates` | 19:26:29 | yes | 9.97 (1) | 5 | 234.6 | 367.8 | 448.2 | PASS |
| 25 | [46056633649](https://github.com/kosker-07/Book4me/actions/runs/46056633649) | `43e7aa83` | pull_request / `feature/ops-dept-1-permissions` | 19:25:47 | yes | 13.63 (1) | 3 | 188.1 | 243.0 | 337.0 | PASS |
| 26 | [46056236590](https://github.com/kosker-07/Book4me/actions/runs/46056236590) | `e3a8b374` | pull_request / `feature/ops-dept-2-gates` | 19:22:26 | - | - | - | - | - | - | not measured (Run npm run test:server) |
| 27 | [46055289963](https://github.com/kosker-07/Book4me/actions/runs/46055289963) | `c2446194` | pull_request / `feature/tour-1` | 19:14:32 | yes | 5.70 (1) | 3 | 187.4 | 323.6 | 344.5 | PASS |
| 28 | [46055249194](https://github.com/kosker-07/Book4me/actions/runs/46055249194) | `92c87089` | pull_request / `feature/list-filter-api-2` | 19:14:11 | no (older workflow) | - | 5 | 239.9 | 361.1 | 432.8 | PASS |
| 29 | [46054661323](https://github.com/kosker-07/Book4me/actions/runs/46054661323) | `0e61b680` | pull_request / `feature/own2-contract-import-owner` | 19:09:18 | yes | 11.84 (1) | 4 | 228.9 | 284.3 | 339.9 | PASS |
| 30 | [46054427248](https://github.com/kosker-07/Book4me/actions/runs/46054427248) | `73e6c0be` | pull_request / `feature/list-filter-api-2` | 19:07:21 | - | - | - | - | - | - | not measured (CI policy contracts (tests/ci, no database)) |

## Does p95 track load?

Yes, but only moderately, and the idle guard hides most of the effect. Over the 17 measured runs
that also carry a `1-min load` value, the Pearson correlation between host load and search p95 is
**r = 0.54** (and with jobs-in-flight `r = 0.54`). Load itself is only partly explained by the
sampled jobs in flight (**r = 0.62**), so the reported load is not purely this repo's concurrency —
the runner agents share a machine or the box carries outside load. Bucketed, p95 rises with load:

| 1-min load at measurement | runs | mean p95 (ms) | min | max |
|---|---|---|---|---|
| < 10 | 4 | 284.9 | 214.2 | 367.8 |
| 10 – 13 | 3 | 271.2 | 243.6 | 285.7 |
| ≥ 13 | 10 | 380.2 | 243.0 | 543.0 |

The busiest band (≥13) has a mean p95 about **95 ms (~33%) higher** than the quietest band (<10),
and it contains the only failure above 500 ms. 18 of 19 measured runs passed; the single FAIL was the
base push [#46057358291](https://github.com/kosker-07/Book4me/actions/runs/46057358291) at
**p95 = 543 ms**, measured after 42 idle polls when the load had fallen to 14.49 (below the 16-CPU
guard ceiling). So a run can still fail at a load the guard is willing to accept: the guard caps the
ceiling at `nproc`, it does not get the host quiet.

## What this means for SEARCH-PERF-1 (#1312 / PR #1333)

- The p95 reds look **load-sensitive rather than a fixed code regression**: p95 rises ~33% from the
  quietest to the busiest accepted load band, and the only FAIL is a base push measured at load 14.49.
  Caveat, stated plainly: no branch in this 30-run window has both a PASS and a FAIL, so this is
  correlation across runs at different loads, not a same-head A/B swap.
- The idle guard (load < nproc) already removes the worst contention, yet p95 still climbs by ~33%
  between the quietest and busiest accepted bands. A 500 ms budget measured at load 15 is roughly a
  400 ms budget at load 7.
- Two levers help and are outside this doc's lane: (1) run the perf smoke on a quiet/dedicated host
  (see `ci/perf-host-isolation` #1040 and its HOST BUSY guard), and/or (2) lower the acceptance
  ceiling toward `nproc/2` so the measurement is taken at a comparable load. Which lever is chosen is
  a code/CI decision for #1312.
- Caveat: n = 17 with load, small sample, and load is a 1-minute average from a shared box. The
  direction is clear; the exact coefficient is not a precise model.
