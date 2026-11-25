
## AI chat "AI_NOT_CONFIGURED" on staging (#567, 2026-11-23)

- Seeded owner assistant rows carry an Anthropic model (`033_ai_agents.sql`); with
  `AI_PROVIDER=deepseek` that id went to `api.deepseek.com` and got 400. A leftover
  `AI_MODEL` did the same through the client default. `server/ai/model.ts` now has
  `modelForProvider()` and both the per-call id and the configured default pass it.
- `req.model` reaching the client is already `AI_MODEL || DEFAULT_MODEL` (Anthropic
  default), so "the agent's model wins" is not true once `AI_MODEL` is set.
- Full suite on a fresh isolated DB at `b9b61f2`: 701 tests, 0 fail, 0 skips in ~12 min
  while CI used the shared DB. AI tests must run with `DATABASE_URL` set or they skip.

## Local DB-backed test recipe (JARVIS-L2, WSL, 2026-11-25)

- No system Postgres here; run a throwaway container:
  `docker run -d --name jl2-<task>-pg -e POSTGRES_PASSWORD=pg -e POSTGRES_DB=bed4book -p 55XXX:5432 postgres:16`
- Then `export DATABASE_URL="postgres://postgres:pg@127.0.0.1:55XXX/bed4book"` and `npm run db:migrate`
  (applies `server/migrations` in order, currently through `112_*`).
- Run one file with `npx tsx --test --test-concurrency=1 tests/server/<file>.test.ts`.
- Always `docker stop` + `docker rm -v` the container afterwards; the CI docker-volume
  guard fails at more than 50 dangling volumes.
