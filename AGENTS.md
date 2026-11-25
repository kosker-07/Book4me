
## Code search: use Graphify first (owner order, 2026-11-25)

The repo has a Graphify code graph (`https://api.graphify.com/mcp`, repository
`kosker-07/Book4me`). It is rebuilt after every merge to base. If your agent has the
Graphify tools, use them **before** you grep or open whole files:

- **Where is X defined:** `graphify_find`.
- **Who calls X:** `graphify_callers`.
- **What breaks if I change X:** `graphify_impact`.
- **Which tests cover X:** `graphify_tests_for`.
- **How does feature Y work:** `query_graph`.

Open a file only for the lines you will change. Do not read whole files to find
something the graph can answer: it costs tokens and time. Each graph result carries
the commit it was built from (`commitSha`). Files changed after that commit must be
read directly.

Graphify also reviews every PR automatically. Before you post DONE, read that review
(`review_status` with your PR number). Fix every **blocking** finding. Say in the PR
body why each advisory finding on the code you touched was left as it is.

## AI chat "AI_NOT_CONFIGURED" on staging (#567, 2026-11-23)

- Seeded owner assistant rows carry an Anthropic model (`033_ai_agents.sql`); with
  `AI_PROVIDER=deepseek` that id went to `api.deepseek.com` and got 400. A leftover
  `AI_MODEL` did the same through the client default. `server/ai/model.ts` now has
  `modelForProvider()` and both the per-call id and the configured default pass it.
- `req.model` reaching the client is already `AI_MODEL || DEFAULT_MODEL` (Anthropic
  default), so "the agent's model wins" is not true once `AI_MODEL` is set.
- Full suite on a fresh isolated DB at `b9b61f2`: 701 tests, 0 fail, 0 skips in ~12 min
  while CI used the shared DB. AI tests must run with `DATABASE_URL` set or they skip.
