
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
