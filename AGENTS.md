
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

## Mutations and the local test run (2026-11-24, #653)

- `infra/mutations/M*` is shared with other checkouts' CI shards. Before adding one, take the
  next free ID on the base branch, and check with `git ls-tree origin/claude/clever-thompson-awnwcc infra/mutations/`
  — IDs already taken by unmerged branches will collide at merge.
- `node infra/scripts/mutation-check.mjs --only M36` is a CI-shard contract, not a local tool:
  every invocation runs a full `test:server` sweep. To confirm a mutation locally, apply the
  patch to the tree, run the single test file with `--test-name-pattern`, then `git checkout`
  the two files.
- Run the full suite with `CI=true NODE_ENV=test DATABASE_URL=…`: without `CI`, `server/fx.ts`
  serves a 60 s process-local rate cache and FX tests read stale rows.
