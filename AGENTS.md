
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
