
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

## SEARCH-F1 (#729) gate, 2026-11-25

- Local gate on fresh DB: build OK, migrations up to date, full `test:server` (CI=true NODE_ENV=test)
  713/713 pass, 0 fail, 0 skips.
- CI-3 frozen list: `tests/ci/ci3-baseline.json` holds the exact M6 mutation anchors. Adding fields to
  the search response invalidates them; fix the two `supplierResults], pagination` sites, then
  `node --test tests/ci/` must pass.
