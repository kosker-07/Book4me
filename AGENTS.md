
## HB-GRANT (#527) supplier visibility reuses distribution rules (2026-11-23 01:26 UTC)

- Branch `feature/hb-grant-visibility` @ `b160e01`. Migration 125 turns `marketplace_distribution_rules`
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
