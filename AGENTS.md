
## AI chat "AI_NOT_CONFIGURED" on staging (#567, 2026-11-23)

- Seeded owner assistant rows carry an Anthropic model (`033_ai_agents.sql`); with
  `AI_PROVIDER=deepseek` that id went to `api.deepseek.com` and got 400. A leftover
  `AI_MODEL` did the same through the client default. `server/ai/model.ts` now has
  `modelForProvider()` and both the per-call id and the configured default pass it.
- `req.model` reaching the client is already `AI_MODEL || DEFAULT_MODEL` (Anthropic
  default), so "the agent's model wins" is not true once `AI_MODEL` is set.
- Full suite on a fresh isolated DB at `b9b61f2`: 701 tests, 0 fail, 0 skips in ~12 min
  while CI used the shared DB. AI tests must run with `DATABASE_URL` set or they skip.

## Offline demo `src/updates/` — pure rules must not be `-ui` (#693, 2026-11-25)

- `tools/load.js` bundles only updates whose filename has no `-ui`, so `tests/unit.js`
  can only reach rules that live in a plain module. `src/updates/u010b-showcase-v2-ui.js`
  is UI-only and never loads in the Node suite.
- Put shared demo rules in their own `src/updates/uNNNa-<name>.js` and call them from the
  `-ui` file (example: `u018a-package-placement.js`, `B4M.pk.match` for S1-163).
- `dist/index.html` is tracked; rebuild it with `node tools/build.js` in the same commit.
- On the WSL laptop `node tests/unit.js` has 4 pre-existing failures: the sample-data
  folder `../../paket/book4me-ai-devir-paketi/ornek-veriler` is not checked out here
  (3 reader tests + OCR). Compare counts, not just the exit code.

## CI

- PR branches do not commit `docs/CODEMAP.md`; on a conflict take base's copy (`git checkout origin/<base> -- docs/CODEMAP.md`). The bot refreshes it after each merge.
