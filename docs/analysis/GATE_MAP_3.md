# Gate map 3 — seven pre-live gates, evidence refresh at `ea40bd9c`

Snapshot: 2026-11-27T15:50Z, re-anchored 2026-11-27T19:55Z at base `83bcbe5e`. Base `ea40bd9c` (merge of #1243). Refresh of `GATE_MAP_2.md`
(#1078 / PR #1083, measured at `a39becf4` on 26 Nov). Docs only; one token moved (gate 5).

Source of the gate list: `docs/PRODUCTION_READINESS.md` §6 (7 gate lines, one `as of` stamp each).
Contract test: `tests/ci/gl6-readiness-gates.test.mjs` (GL6-1..GL6-6, all six passed in the newest
nightly).

## 1. Summary

| token | count | change vs GATE_MAP_2 (26 Nov) |
|---|---|---|
| GREEN | 2 | unchanged |
| AMBER | 2 | **+1: gate 5 moved PENDING -> AMBER** (oversell spec is green at PR #423 head) |
| BLOCKED | 3 | unchanged |
| PENDING | 0 | -1 (gate 5) |

## 2. Gate-by-gate evidence

| # | gate (§6 line) | token | evidence at this snapshot | what closes it |
|---|---|---|---|---|
| 1 | Issue #59 Phase 1 slice complete | BLOCKED | #59 OPEN. Same 8 open P0 items as yesterday: #14 #16 #17 #18 #59 #60 #191 #196 (evidence table in `P0_AUDIT_2.md`, PR #1082). | close the evidence-complete P0s; #59 stays the umbrella |
| 2 | Zero unresolved P0 + owner acceptance of P1 exceptions | BLOCKED | same 8 items; still no P1 exception list in the repo | Claude closes them and records P1 acceptance |
| 3 | J11a real-PG end-to-end API green (buyer secrecy, inventory released once) | GREEN | `tests/server/phase1-api.integration.test.ts`; PR #70 merged 2026-11-14 (`9085d9c`). Full server suite green on today's base push run 46026552182 (`ea40bd9c`) and on 46006959692 (`70b7f32a`). | nothing, unless the test is edited |
| 4 | Tenant 404 sweep J16, finance tenant J8a, M37-M40 mutation evidence | GREEN | `tenant-404-sweep`, `tenant-404-booking`, `tenant-404-admin-j16c`, `finance-tenant`; baseline holds M37, M38, M40. **M39 is still not in `tests/ci/ci3-baseline.json`** (grep count 0). | add M39 or reword the gate to M37/M38/M40 |
| 5 | 100 concurrent requests over five allotments: no oversell, stable price snapshot | AMBER | PR #423 (`feature/l2-gl3-oversell-100x5`) is OPEN, non-draft, MERGEABLE, **ACCEPTED** (Claude, 2026-11-26 @ `d091a637`); head `15f2b5bf` adds `tests/server/oversell-100x5.integration.test.ts` and its `server` job passed (9m02s, run 45787986062) on real PG. Not merged yet. | merge #423; the green 100x5 run already exists at its head |
| 6 | Backup/restore drill plus credentials, monitoring, alerting, rollback rehearsal | AMBER | drill step green in the 26 Nov nightly server job (run 45756750260); the 27 Nov nightly skipped it because the CI policy step failed first (see §3). PR #422 (weekly schedule + artifact + alert) is now a **draft and CONFLICTING**, so it cannot be merged as-is. Credential rotation, prod monitoring and rollback rehearsal unrehearsed. | fix #422 conflicts and undraft it; rehearse rollback with the owner |
| 7 | Separate production DB, outbound mail, AI budget caps, health checks, domain ownership | BLOCKED | `/ready` is `server/app.ts:103` and still probes only `SELECT 1`; GL1 startup/env checks remain issue #411 with no PR on base; prod DB, outbound mail, AI caps and `agent.bed4book.com` ownership are owner decisions | owner authorization; not closable from the repo |

## 3. CI evidence and one live CI defect

Today's base merges: #1048 (`f14524e5`, mutation wave 9), #1212 (`bd522a26`, codemap cap 40),
#1231 (`b449f2a4`, m17-C2 system-admin target), #292 (`70b7f32a`, stop-sale S1-021), #1243
(`ea40bd9c`, CI-24 sweep keeps room for 30 more mutants).

- Base `70b7f32a`: server 46006959692, web 46006959626, codemap 46006959592 — all `success`.
  Base `ea40bd9c`: server 46026552182 and codemap 46026552371 — both `success`; no web run because
  that merge touches only `tests/ci` + `infra`, which the web workflow does not select.
- Push runs execute the `server` job only (`mutation`, `mutation-final`, `perf` are `skipped`), so
  mutation evidence comes from nightlies, not from today's pushes.

Newest scheduled server run: **45941719358**, 2026-11-27T04:44Z, head `8b5858ba`, `failure`.

- The run has 7 jobs. `mutation` = `skipped` (0 shards ran) because `server` failed first;
  `mutation-final` failed as the aggregator; `perf` passed.
- Failing step: `server` -> **`CI policy contracts (tests/ci, no database)`**, one test:
  `CODEMAP-2: --check renders under the 150 KB limit` — "rendered size out of range: 153876"
  (`tests/ci/codemap.test.mjs:25`, limit `150 * 1024` = 153,600). A codemap-size breach, not a
  product regression; every later step in that job was skipped (migrations, drill, `test:server`).
- At base `ea40bd9c` the rendered codemap is **152,429 bytes**, so CODEMAP-2 passes today with
  **1,171 bytes of headroom**. The next docs merge that adds sections can break it again; the
  durable fix is a codemap cap or a limit change, not a re-refresh.

Nightly before that: **45756750260** (26 Nov 04:40Z, `40e3fecb`) — `server` passed, including the
`Backup -> restore drill` step; the failure was mutation shard `mutation (17, M35,M36)` (45 shards
in the plan, 43 green). Newest fully green nightly remains **44454990711** (2026-11-19).

Second signal: the scheduled **CI-12 stale-run janitor** workflow failed on every scheduled run since
26 Nov (45812937998, 45893026343, 45933876823, 46002322456). It gates no product code but is red.

## 4. Owner actions, in order

1. Merge #423 (gate 5's green 100x5 already exists at its head); fix conflicts and undraft #422.
2. Close the evidence-complete P0 items (#14 #16 #17 #18 #191 #196), keep #59/#60 as umbrellas.
3. Decide gate 4's wording (add M39 or reword) and gate 7's owner decisions; rehearse rollback.

## 5. Graphify

Expected on a docs-only diff: "Skipped - only changes documentation", gate PASS, advisory on the blast radius. Recorded on the PR body with the reviewed commit.

## 6. Base move after the snapshot

`83bcbe5e` (27 Nov, #863 special-offer price snapshot) inserted `app.get("/health", ...)` as
`server/app.ts:102`, so every line from `:102` down shifted by +1: `/ready` is now `:103`.
The seven tokens in section 1 were re-read against `docs/PRODUCTION_READINESS.md` section 6 at
`83bcbe5e`: six still match the base file; gate 5 stays AMBER here because #423 is ACCEPTED and
unmerged while the base line still says PENDING. Only the line number moved in this pass.
No `web/` or `server/` behaviour changed for any gate row.
