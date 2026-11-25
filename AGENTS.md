
## AI chat "AI_NOT_CONFIGURED" on staging (#567, 2026-11-23)

- Seeded owner assistant rows carry an Anthropic model (`033_ai_agents.sql`); with
  `AI_PROVIDER=deepseek` that id went to `api.deepseek.com` and got 400. A leftover
  `AI_MODEL` did the same through the client default. `server/ai/model.ts` now has
  `modelForProvider()` and both the per-call id and the configured default pass it.
- `req.model` reaching the client is already `AI_MODEL || DEFAULT_MODEL` (Anthropic
  default), so "the agent's model wins" is not true once `AI_MODEL` is set.
- Full suite on a fresh isolated DB at `b9b61f2`: 701 tests, 0 fail, 0 skips in ~12 min
  while CI used the shared DB. AI tests must run with `DATABASE_URL` set or they skip.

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
