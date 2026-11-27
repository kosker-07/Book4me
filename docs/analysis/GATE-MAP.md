# GATE-MAP — evidence for the seven pre-live gates

Task: #761 (V1 milestone M4, all seven pre-live gates green by Fri 11 Dec).
Source of the gate list: `docs/PRODUCTION_READINESS.md` §6 "Mandatory pre-live gates".
Base: `claude/clever-thompson-awnwcc` @ `867d71c`. All rows re-checked on **2026-11-25**; re-verified at `558ab9d` the same day (#691 was test-only, so no anchor below moved).
Docs only: no product code and no spec text is changed by this file.

Status tokens are the ones §6 defines: **GREEN** = evidence in this repository or in CI,
**AMBER** = partially evidenced, work in flight, **PENDING** = not started,
**BLOCKED** = depends on an open item or an owner decision.

## 1. Gate table

| # | Gate (quoted from §6) | Evidence today | Open PRs / issues that move it | Owner action | Status |
|---|---|---|---|---|---|
| G1 | "Issue #59 full Phase 1 definition met: tenant access, DMC users, hotel/room/contract/manual import, price/distribution, search/booking/voucher/proforma/cancel/finance, existing AI Center, session, audit and security." | #59 OPEN. 8 issues carry a `P0` marker in the title (#14, #16, #17, #18, #59, #60, #191, #196; #59, #60 and #196 as `[JARVIS][P0]`); 6 of them name one slice of this gate (price chain, hotel/room CRUD, DMC trade panel, reservation lifecycle, packages E2E in CI, browser QA). | No single PR closes the gate; the P0 list is the tracker. | Owner acceptance of remaining P1 gaps (§6 gate 2 wording) | **BLOCKED** |
| G2 | "Zero unresolved P0; documented owner acceptance of P1 exceptions." | Same 8 P0 issues, all OPEN at `867d71c`. No owner acceptance of P1 exceptions exists in the repository; the closest artefact is the approval list in `docs/analysis/GOLIVE_OWNER_PACK.md` (#526), which is an owner pack, not an acceptance record. | — | Owner must write the P1 exception acceptance, or the 8 P0 issues must close | **BLOCKED** |
| G3 | "J11a PR #70 real PG end-to-end API test green, including buyer secrecy and inventory release exactly once." | PR #70 **MERGED** 2026-11-14T21:17:08Z. Case: `tests/server/phase1-api.integration.test.ts:98` — `J11a phase-1 API: DMC setup, distribution, search, booking, voucher, cancellation and inventory`; it skips only when `DATABASE_URL` is unset. Green today: nightly run [45551937842](https://github.com/kosker-07/Book4me/actions/runs/45551937842) **server job success** (job 138994891082, 2026-11-25T05:12Z, head `baa88f1`). | — | None | **GREEN** |
| G4 | "Tenant 404 sweep J16, finance tenant J8a and M37–M40 mutation evidence reviewed." | Four files present: `tenant-404-sweep` (2 cases), `tenant-404-booking` (2), `tenant-404-admin-j16c` (1), `finance-tenant` (3) = 8 cases by `grep -cE '^\s*(test\|it)\('`. Inventory: `tests/server/tenant-404-route-inventory.md` (45 route rows). Mutations M37, M38, M40 are in `tests/ci/ci3-baseline.json` and `infra/mutations/`; **M39 does not exist** (89 mutation files at base). The newest nightly does not carry mutation evidence — see §3. | Add M39 (or correct the gate wording to M37, M38, M40) | None | **GREEN** with a wording defect |
| G5 | "100 concurrent requests against five allotments: no oversell, stable price snapshot." | No such test on base. Red spec lives in draft PR #423 (`feature/l2-gl3-oversell-100x5`, created 2026-11-22T00:11:56Z, MERGEABLE, **draft**, checks never ran green). | #423 | None | **PENDING** |
| G6 | "Backup and restore drill successful; credentials/rotation, monitoring, alerting and rollback rehearsed." | Drill itself proven: step "Backup → restore drill (and self-test that a tampered restore fails)" succeeded in nightly run 44862581994 (2026-11-21). Runbook: `infra/runbooks/backup-restore.md`. Weekly schedule PR #422 is **CONFLICTING** today, so the automation cannot land without a rebase. Credential rotation, production monitoring/alerting and a rehearsed rollback are unrehearsed. | #422 (conflicted), #754 steps 4-6 (owner, PROD1) | Owner runs #754 steps 4-6 on the production environment | **AMBER** |
| G7 | "Separate production DB, outbound email configuration, AI budget, health checks and domain ownership approved." | `/ready` exists at `server/app.ts:101` but probes only the DB (`SELECT 1` → `{ok, database}`); no env validation, no mail check, no AI budget check. GL1 adds that: PR #435 (`feature/gl1-ready-startup-checks`, MERGEABLE) brings `server/readiness.ts` and `tests/server/gl1-ready.test.ts`. AI budget caps: `112_ai_budget_caps.sql` adds `platform_settings.ai_daily_token_ceiling` / `ai_daily_eur_cap`, and both stay **NULL = not configured** until an operator sets them. | #435 (#411 GL1) | Owner: production DB (#754 step 2), outbound mail secrets, AI cap values, `agent.bed4book.com` ownership (§4, §5, #526) | **BLOCKED** |

Count today: **2 GREEN, 1 AMBER, 3 BLOCKED, 1 PENDING** — the same totals §6 states as of 2026-11-22, but two evidence lines weakened (G4 mutation CI, G6 landing PR). See §3.

## 2. Open P0 issues, by gate

| Issue | Title (trimmed) | Gate it blocks |
|---|---|---|
| #14 | P0 Fiyat zinciri: kapanış ve regresyon | G1, G2 |
| #16 | P0 Otel/oda yönetimi: tam CRUD ve envanter | G1, G2 |
| #17 | P0 DMC ticaret paneli: alıcı/satıcı akışı | G1, G2 |
| #18 | P0 Rezervasyon operasyonu: yaşam döngüsü | G1, G2 |
| #59 | Phase 1 complete commercial vertical slice | G1, G2 |
| #60 | Master P0/P1 execution list | G2 |
| #191 | P0 CI gap after #174: run S1-160a..d Packages E2E in web workflow | G1 (CI evidence), G2 |
| #196 | P0 Browser QA for corporate header PR #195 | G1 (UI evidence), G2 |

Count: **8 open P0 issues**, 6 of them with a named slice of gate 1. Any issue added to the `P0` list before 11 Dec pushes G2 further away, and G2 cannot close while G1 is blocked.

## 3. What changed in the evidence since the 2026-11-22 stamp

1. **The nightly mutation evidence is stale and the newest nightly is red for an infrastructure reason.**
   - Run [45551937842](https://github.com/kosker-07/Book4me/actions/runs/45551937842) (2026-11-25T05:12Z, head `baa88f1`): `mutation-plan` **success**, `server` **success**, and **all 44 mutation shards failed**.
   - Root cause is not a mutation result. Each shard aborts in `scripts/ci-pg-tune.sh`:
     `psql: error: connection to server at localhost, port 35115 failed: FATAL: database "bed4book_test" does not exist` (shard 18 = M37, M38, job 138998862162, `##[error]Process completed with exit code 2`). The service Postgres came up without the database.
     Recount: `actions/runs/45551937842/jobs?per_page=100&filter=latest` holds **44** jobs named `mutation (...)` and all 44 end `failure`; the shard numbering runs 1-44 (last `mutation (44, M115)`). Shard 18 is the one quoted above. Count with pagination: `gh api --paginate "repos/<repo>/actions/runs/45551937842/jobs?per_page=100&filter=latest" --jq '[.jobs[]|select(.name|startswith("mutation ("))]|length'` — the unpaginated call caps at 30.
   - Run 45106266596 (2026-11-23, head `f45aae9`): `perf` failed, `server` and all mutation shards cancelled.
   - Run 44977752372 (2026-11-22): cancelled.
   - Run 44862581994 (2026-11-21): failed only in shard 9 `npm ci` (`esbuild` `ETXTBSY`), a dependency-install race.
   - The last nightly where every mutation shard reported success is 44454990711 (**2026-11-19**, head `db37866`) — the same run §6 already cites. So G3 and G4 rest on a six-day-old mutation sweep plus today's server job.
2. **G6's landing PR is now worse than "in flight".** #422 is `CONFLICTING`; it needs a rebase before the weekly drill can be scheduled. The drill evidence itself (44862581994) is still valid.
3. **G7 gained a concrete shape.** PR #435 (GL1) is open and mergeable, so "health checks" moves from "in flight, unnamed" to one mergeable PR; production DB, mail and AI cap values remain owner decisions, and the AI caps are provably unset (NULL columns, no row seeded).

## 4. Owner action list (from #754 and #526)

| Item | Where it is tracked | Gates it closes |
|---|---|---|
| Empty `production` Railway environment, separate Postgres, no public proxy | #754 steps 1-3 | G7 |
| Production backups + a dated restore drill on production | #754 steps 4-6 | G6, G7 |
| Outbound mail secrets and sender domain | #754, `docs/analysis/GOLIVE_OWNER_PACK.md` §4 | G7 |
| AI budget cap values (`ai_daily_token_ceiling`, `ai_daily_eur_cap`) | `112_ai_budget_caps.sql`, #526 §4 | G7 |
| `agent.bed4book.com` ownership and DNS cutover | #526 §1, §5 | G7 |
| P1 exception acceptance in writing | §6 gate 2 | G2 |

## 5. How to re-check a row

```bash
# base and gate text
git log --oneline -1 origin/claude/clever-thompson-awnwcc
sed -n '/## 6/,/## 7/p' docs/PRODUCTION_READINESS.md

# G3/G4 test files and case counts
git ls-tree -r --name-only origin/claude/clever-thompson-awnwcc | grep -E 'tenant-404|finance-tenant|phase1-api'
grep -cE '^[[:space:]]*(test|it)\(' tests/server/tenant-404-sweep.integration.test.ts

# G4 mutation entries: M39 must not be in either list
git show origin/claude/clever-thompson-awnwcc:tests/ci/ci3-baseline.json | grep -oE '"M3[5-9]"|"M4[0-2]"' | sort -u
git ls-tree --name-only origin/claude/clever-thompson-awnwcc infra/mutations | grep -E 'M3[5-9]|M4[0-2]'

# nightly: shard-level result and the failing step
gh run list --workflow 410298730 --event schedule --limit 5
gh api --paginate "repos/kosker-07/Book4me/actions/runs/<run>/jobs?per_page=100&filter=latest" \
  --jq '.jobs[]|"\(.name) \(.conclusion)"'   # paginate: the default page holds 30 jobs, and 45551937842 has 44 mutation shards

# G5/G6/G7 PR state
gh pr view 423 --json isDraft,mergeable,state
gh pr view 422 --json isDraft,mergeable,state
gh pr view 435 --json isDraft,mergeable,state
```

## 6. Limits of this table

- The status tokens are the §6 contract tokens, checked by `tests/ci/gl6-readiness-gates.test.mjs`. This file does not change those lines; it only records what backs them today.
- G4's tenant-404 sweep covers only the routes listed in `tests/server/tenant-404-route-inventory.md` (45 rows, 40 of them still "Pending PG execution"). A new tenant route needs an inventory row and a case before G4 can be called complete.
- CI job ids and run ids above are point-in-time. Re-read them before quoting in a review; a queued run reports `conclusion: null`.
