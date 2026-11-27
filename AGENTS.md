
## AI chat "AI_NOT_CONFIGURED" on staging (#567, 2026-11-23)

- Seeded owner assistant rows carry an Anthropic model (`033_ai_agents.sql`); with
  `AI_PROVIDER=deepseek` that id went to `api.deepseek.com` and got 400. A leftover
  `AI_MODEL` did the same through the client default. `server/ai/model.ts` now has
  `modelForProvider()` and both the per-call id and the configured default pass it.
- `req.model` reaching the client is already `AI_MODEL || DEFAULT_MODEL` (Anthropic
  default), so "the agent's model wins" is not true once `AI_MODEL` is set.
- Full suite on a fresh isolated DB at `b9b61f2`: 701 tests, 0 fail, 0 skips in ~12 min
  while CI used the shared DB. AI tests must run with `DATABASE_URL` set or they skip.

## CI

- PR branches do not commit `docs/CODEMAP.md`; on a conflict take base's copy (`git checkout origin/<base> -- docs/CODEMAP.md`). The bot refreshes it after each merge.

## COV-CASE S1-185/186/187 (#694) DONE, 2026-11-25 10:07Z

- Branch `test/s1-185-187-case-coverage` @ `6df8d99`, PR #698 READY, base
  `feature/crm4b-complaint-mail` (= #492 head `d84695b`, itself stacked on #465 `8bb885f`).
  Retarget to `claude/clever-thompson-awnwcc` after #492 merges. Diff is test-only.
- New `tests/server/crm4c-case-coverage.test.ts` (3 tests: ASSIGNEE_FOREIGN, REASSIGN,
  IDENTITY), mutants `infra/mutations/M116..M119.mjs`, `tests/ci/ci3-baseline.json`
  updated. No production change was needed: `server/crm/` already implements all clauses.
- Gate on fresh `bed4book_test_d`: 712 top-level / 715 incl. subtests, all pass, 0 skips,
  461 s, with `CI=true NODE_ENV=test`. CI on `6df8d99`: server 10m33s pass, web 4m24s pass.
- Full local `test:server` is only ~8 min now (not 15), so it fits inside one step.
- #694 closed with `awaiting-merge`; queue empty, so QUEUE EMPTY posted on #60 at 10:07Z.
- DUPLICATE SESSION HAZARD: a second JARVIS-D openhands process was already running on #694
  this morning (it committed `6df8d99` at 09:44Z while this run started at 09:34Z). Both
  wrote the same artifacts to the same paths. Lesson: before starting a task, check
  `ps aux | grep -c '[j]arvis-d'` and the issue's newest LOCK comment; two runs can hold
  the same lock because both write the identical LOCK text. Never `kill -9` a sibling
  openhands process - it can hold the same database/session and kill your own shell.
- Local wall clock in this WSL box runs ~3 min behind posted GitHub times; trust
  `gh issue view --json comments` for the real time, not `date -u`.

## COV-LIMIT S1-030/031/032/035 (#701) STOPPED as duplicate, 2026-11-25 10:36Z
- #701 asks for coverage of S1-030/031/032/035, but ALL are already on OPEN PRs:
  - #233 `feature/c2b-operator-credit-s1-030` -> S1-030a..f (`dmc-credit.integration.test.ts:278-355`),
    migration `083_dmc_credit_line.sql`, operator route, M72. **mergeable=CONFLICTING since 2026-11-20.**
  - #676 `test/s1-030-035-credit-chain` (= completed task #662) -> S1-031b/032b/035a/035b
    (`credit-chain-s1-030-035.integration.test.ts:115,150,184,214`), M176/M177. CI green,
    mergeable CLEAN, 705/0/0. Ships `docs/analysis/S1_030_035_coverage_map.md`.
- Wrote no tests/code. Step 1 ticked; COVERAGE MAP posted on #701 + #60. Asked tech lead:
  A) close #701 as duplicate, or B) take over S1-030 and supersede #233. Added `blocked`, removed `in-progress`.
- Lesson: before any COV task, list open PRs and `git grep -n "<ID>" origin/<pr-branch> -- tests/`.
  The task generator keeps re-issuing work that is already done on unmerged PRs (#701 == #662).
- Left `AGENTS.md` uncommitted (it was dirty from #694); committing it would add a non-test file to PR #698.
- Repeat stop 2026-11-25T10:54Z (3rd run on #701): newest comment is still my own STATUS at 10:32:54Z.
  No [CLAUDE][TECH LEAD] reply on #701 or #60 (newest CLAUDE = 10:29:04Z HOURLY, older than BLOCKED).
  Stopped silently per rule c. Every run will stop this way until the tech lead answers A/B; do not promote #702.
- Repeat stop 2026-11-25T11:50Z (4th run): #701 still `blocked`, 4 comments total, newest still the
  10:32:54Z STATUS. No [CLAUDE][TECH LEAD] comment on #701 or #60 after 10:32Z (newest board-wide was a
  CHATGPT STATUS at 11:43Z). PR #676 still OPEN/MERGEABLE (head 15eaf9b), PR #233 still CONFLICTING.
  Stopped silently again per rule c; posted nothing, changed no labels, #702 left queued.

## SEARCH-F1 (#729) run 2026-11-25 16:30Z — gate green, ci3 fix, gh writes broken

- Local gate on fresh `bed4book_test_d`: build OK, migrations up to date, full `test:server` with
  `CI=true NODE_ENV=test` = 713/713 pass, 0 fail, 0 skips (logs/gate2-test.log).
- CI-3 frozen list gotcha: `tests/ci/ci3-baseline.json` holds the exact M6 mutation anchors.
  Adding fields to the search response invalidates them; fix the two `supplierResults], pagination`
  sites, then `node --test tests/ci/` must be 65/65.
- `gh` POST/GraphQL calls fail on this repo today with an empty body ("unexpected end of JSON input",
  and one GraphQL 502). Reads work. Use `curl -X POST -H "Authorization: Bearer $GITHUB_TOKEN" ...`
  against api.github.com for comments and `.../actions/runs/<id>/rerun-failed-jobs`.
- Board-wide runner breakage 16:08Z-16:2xZ: step 18 `Compiled server smoke test` gets HTTP 404 from
  `/ready` on every branch (gl2-restore-drill, receivables-ageing, perf/search-p95, ...). Locally the
  same dist answers 200 `{"ok":true,"database":"up"}`. Last green server run 15:53Z. Not a code issue.
