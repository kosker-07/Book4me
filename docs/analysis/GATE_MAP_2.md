# Gate map 2 — seven pre-live gates, evidence refresh at `a39becf4`

Snapshot: 2026-11-26T18:48Z. Base `a39becf4` (`claude/clever-thompson-awnwcc`).
Refresh of `docs/analysis/GATE-MAP.md` (#761 / PR #770). Docs only. No gate token is changed without
naming the evidence; where evidence moved, the delta is stated.

Source of the gate list: `docs/PRODUCTION_READINESS.md` §6 "Mandatory pre-live gates" (7 lines,
1 line per gate, tokens GREEN / AMBER / PENDING / BLOCKED). Contract test:
`tests/ci/gl6-readiness-gates.test.mjs` enforces one token + an `as of` stamp per line.

## 1. Summary

| token | count | change vs 2026-11-22 |
|---|---|---|
| GREEN | 2 | unchanged |
| AMBER | 1 | unchanged (drill proven, ops rehearsal still open) |
| BLOCKED | 3 | unchanged |
| PENDING | 1 | unchanged (oversell 100x5 still has no green run) |

The gate text itself is stale in one respect worth correcting at the next §6 edit: it says nightly
evidence is run 44454990711 with "all 10 mutation shards", while the real newest nightly has **45**
mutation jobs. See §3.

## 2. Gate-by-gate evidence

| # | gate (§6 line) | token | evidence at this snapshot | what closes it |
|---|---|---|---|---|
| 1 | Issue #59 Phase 1 slice complete | BLOCKED | #59 still OPEN. The 8 open P0 items are listed with evidence in `docs/analysis/P0_AUDIT_2.md` (PR #1082): 6 of them are evidence-complete and only wait on a close action. | close the 6, keep #59 as umbrella until the rest lands |
| 2 | Zero unresolved P0 + owner acceptance of P1 exceptions | BLOCKED | the same 8 items (#14 #16 #17 #18 #59 #60 #191 #196); no P1 exception list in the repo | Claude closes the 6 evidence-complete ones and records P1 acceptance |
| 3 | J11a real-PG end-to-end API green (buyer secrecy, inventory released exactly once) | GREEN | `tests/server/phase1-api.integration.test.ts`; PR #70 merged 2026-11-14 (`9085d9c`); ran green in nightly run 44454990711 (`server` job) | nothing, unless the test is edited |
| 4 | Tenant 404 sweep J16, finance tenant J8a, M37-M40 mutation evidence | GREEN | `tenant-404-sweep`, `tenant-404-booking`, `tenant-404-admin-j16c`, `finance-tenant` tests; M37 / M38 / M40 in `tests/ci/ci3-baseline.json`. M39 is still absent from the baseline - the gate wording needs this correction | add M39 or reword the gate to M37/M38/M40 |
| 5 | 100 concurrent requests over five allotments: no oversell, stable price snapshot | PENDING | PR #423 (`feature/l2-gl3-oversell-100x5`) is OPEN and MERGEABLE, not merged; no green 100x5 run exists | merge #423 and run it green on real PG |
| 6 | Backup/restore drill plus credentials, monitoring, alerting, rollback rehearsal | AMBER | restore drill step green in nightly 44862581994; PR #422 (weekly schedule + artifact + alert) is OPEN and **CONFLICTING**; credentials rotation, prod monitoring and rollback rehearsal unrehearsed | merge #422 after a conflict fix; rehearse rollback with the owner |
| 7 | Separate production DB, outbound mail, AI budget caps, health checks, domain ownership | BLOCKED | `/ready` probes the DB only; GL1 startup checks are not on base; production DB, outbound mail, AI caps and `agent.bed4book.com` ownership are owner decisions | owner authorization, cannot be closed from the repo |

## 3. Nightly CI evidence (corrected numbers)

Newest scheduled server run: **45756750260**, 2026-11-26T04:40Z, head `40e3fecb`, conclusion
`failure`.

- mutation jobs in that run: **45** (count via `/jobs?per_page=100&filter=latest`; a read without
  `per_page=100` caps at 30 rows, which is where earlier "10" and "28" counts came from)
- 43 shards green; failing shard `mutation (17, M35,M36)` failed inside its own shard step
  ("Mutation shard 17 (baseline first, mutation table, no duplicate final run)", runner `kosker-3`),
  not in `npm ci`; `mutation-final` then failed as the aggregator
- newest fully green nightly: **44454990711**, 2026-11-19, head `db378667`

So the honest §6 sentence today is "nightly green last on 19 Nov; the 26 Nov run has one failing
shard (M35/M36)". The cause of the M35/M36 failure is not diagnosed in this round; `M36` was edited
by #931 (`infra/mutations/M36.mjs` + `tests/ci/ci3-baseline.json`), so a stale baseline pair is the
first thing to check before treating it as a code regression.

Base `a39becf4` itself has **0 workflow runs** (bot codemap commit, `[skip ci]` pattern), so no gate
line can cite "CI green at a39becf4". The last real base CI evidence is the nightly above.

## 4. What this changes for the Friday calendar

- Gates 1 and 2 are the same blocker: 6 P0 items need a close action, not engineering.
- Gate 5 and 6 both wait on an open PR (#423 oversell spec, #422 restore schedule).
- Gate 7 is owner-only.
- No gate in this list can be moved by docs work; the only lane contribution is the evidence above.

## 5. Graphify

Expected on a docs-only diff: "Skipped - only changes documentation", gate PASS, advisory on the
blast radius. Recorded on the PR body with the reviewed commit.
