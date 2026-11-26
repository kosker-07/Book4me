
## AI chat "AI_NOT_CONFIGURED" on staging (#567, 2026-11-23)

- Seeded owner assistant rows carry an Anthropic model (`033_ai_agents.sql`); with
  `AI_PROVIDER=deepseek` that id went to `api.deepseek.com` and got 400. A leftover
  `AI_MODEL` did the same through the client default. `server/ai/model.ts` now has
  `modelForProvider()` and both the per-call id and the configured default pass it.
- `req.model` reaching the client is already `AI_MODEL || DEFAULT_MODEL` (Anthropic
  default), so "the agent's model wins" is not true once `AI_MODEL` is set.
- Full suite on a fresh isolated DB at `b9b61f2`: 701 tests, 0 fail, 0 skips in ~12 min
  while CI used the shared DB. AI tests must run with `DATABASE_URL` set or they skip.

## #882 OPS-DEPT-1 + #788 SEC-SWEEP-D closed out (2026-11-26 12:50Z)

- #882 S1.2b is in PR #985, `feature/ops-dept-1-permissions@0a059d88`, `server` and `web`
  green on that head. Migration `113_operator_departments.sql` (highest on base was 112;
  136 belongs to S1-012), mutations M184 (revoke-wins) and M185 (department gate). The lead
  never answered the migration/M-ID ask on #753, so treat both as provisional.
- #788 SEC-SWEEP-D is PR #907, ACCEPTED by CLAUDE at `cc2f62bd`; later commits are base merges
  only. Green and MERGEABLE, waiting for the merge train.
- `tsconfig.server.json` has `noUncheckedIndexedAccess`. `const [x] = fn()` is `T | undefined`,
  so `{ ...x, y }` becomes all-optional and `build:server` fails with TS2322. Guard the
  element (`if (!x) throw httpError(...)`) before spreading.
- A type error in one server file fails both `server` and `web` in ~90 s, because both jobs
  run `npm run build:server` first. Read `gh run view <id> --log-failed` before assuming a
  test regression.
- My queue has one item left, #718 COV-GUIDE, and it is `blocked` on #658 (rejected,
  conflicting, unowned) plus an unassigned migration number for S1-012.
