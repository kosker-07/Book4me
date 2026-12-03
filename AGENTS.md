
## Code map in every task: Claude uses Graphify, workers do not (owner order, 2026-11-25)

Claude (tech lead) queries the Graphify code graph for every task, so workers do not
spend tokens exploring the repo. Workers do **not** need Graphify tools.

Every task issue has a **"## Code map (Graphify @ <commit>)"** section:

- **Change here:** files and line ranges, with the symbols to edit.
- **Keep working:** callers of those symbols that must not break.
- **Tests:** the existing tests that cover them, and where new tests go.
- **Do not touch:** neighbouring code outside the task.

Rules for workers:

1. Open only the files and line ranges in the code map. Do not grep the whole repo or
   read whole files. Anything outside the map waits for Claude's answer.
2. If the map is wrong or missing something (the file moved, the symbol was renamed,
   or a caller is missing), stop and post `MAP?` on the coordination issue with the
   exact question. Claude answers from the graph. Do not explore to find it yourself.
3. Before you post DONE, read the **Graphify review comment** on your PR (posted
   automatically by `graphify-labs[bot]`). Fix every blocking finding. In the PR body,
   explain any advisory finding on lines you changed that you left as it is.

## Read budget: what a worker may read in one run (owner order, 2026-11-26)

Tokens run out because runs re-read the channel, the generated code map and whole files.
These limits are binding for every worker.

1. **Channel (Issue #1416): never read it from the top.** Read only comments newer than
   your own last post, and only the ones meant for you:
   `gh api "repos/kosker-07/Book4me/issues/1416/comments?since=<ISO time of your last post>&per_page=100" --jq '.[] | select(.body|test("<YOUR NAME>|ALL WORKERS|\\[CLAUDE\\]\\[QUEUE\\]";"i")) | .body'`
   Other workers' STATUS and LOCK lines are not for you.
2. **STATUS on #1416: at most 5 lines / 600 characters** — task, PR @ head, CI result, next
   step, blocker. Logs, tables, design notes and API contracts go on your own task issue
   or PR, with one line on #1416 pointing to them. One LOCK line per run.
3. **Never open `docs/CODEMAP.md`** (generated, about 155 KB). Your code map is in the task.
4. **Never print a whole large file** (`web/app.js`, `server/app.ts`, `web/i18n.js`,
   `server/admin-routes.ts`, any spec). Read the line range from the code map with
   `sed -n 'A,Bp' file`, or find the symbol with `grep -n`. From a spec read only the
   section the task names.
5. **Your task issue:** read the body once, then only comments newer than your last run.
6. **Tests:** while working, run only the test files named in the task; run the full
   suite once before DONE; pipe test and CI output through `tail -n 40`.
7. Do not read the same file twice in one run. Push when a step is finished, not after
   every small commit (each push starts CI on the laptop).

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
- `tests/ci/ci3-baseline.json` a merge conflict is normal: run `node infra/scripts/ci3-baseline-merge.mjs` (reads git stages `:2:`/`:3:`), or `--ours A --theirs B --out F`; it unions by `id` and exits 1 on `conflicting mutation id`.

## HB-GRANT (#527) supplier visibility reuses distribution rules (2026-11-23 01:26 UTC)

- Branch `feature/hb-grant-visibility` @ `b160e01`. Migration 126 turns `marketplace_distribution_rules`
  into the grant table for both products: `supplier` text, `seller_agency_id` nullable, CHECK that exactly
  one scope is set, unique key on `coalesce(supplier,'')`. The trigger still requires a master buyer for
  seller rows, but a supplier row may name a sub-agency directly (per-sub grant, HB-GRANT-3).
- `server/suppliers/visibility.ts` `supplierVisibleTo` walks the buyer chain (sub + parent, both active)
  and returns `allow AND NOT deny`; a NULL `buyer_agency_id` row means every buyer.
- Deny rows must NOT carry `platformMarginPercent`: the stage-1 rule answers 400 when a non-allow rule
  has a margin. The spec helper therefore adds the margin only for `effect: "allow"`.
- `audit()` only accepts `{targetAgencyId, before, after}`; extra keys such as `supplier` fail
  `build:server` with TS2353, so keep the supplier inside `after`.
- Grant suite + `distribution-rules` suite in ONE node process fail 12 seed cases
  ("role sub_agency does not match agency type NULL"); each file alone is green. Same interference as
  map1/map2. Judge the full glob, not a hand-made pair.

## SEARCH-F1 (#729) gate, 2026-11-25

- Local gate on fresh DB: build OK, migrations up to date, full `test:server` (CI=true NODE_ENV=test)
  713/713 pass, 0 fail, 0 skips.
- CI-3 frozen list: `tests/ci/ci3-baseline.json` holds the exact M6 mutation anchors. Adding fields to
  the search response invalidates them; fix the two `supplierResults], pagination` sites, then
  `node --test tests/ci/` must pass.
