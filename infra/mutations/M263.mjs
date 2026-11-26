// Mutation M263 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M263",
  "what": "Sub-agency list and its export lose the parent scope: a DMC reads another DMC's alt agencies",
  "expect": [
    "S1-115f credit-limit list: csv carries the same credit rows as the JSON list"
  ],
  "tests": [
    "tests/server/export.integration.test.ts"
  ],
  "edits": [
    [
      "server/dmc-routes.ts",
      "  \"SELECT id,name,active,parent_agency_id,can_load_products,credit_limit_eur::text AS credit_limit_eur FROM agencies WHERE type='sub' AND parent_agency_id=$1 AND ($2::text = '' OR name ILIKE '%' || $2 || '%') ORDER BY name,id\",",
      "  \"SELECT id,name,active,parent_agency_id,can_load_products,credit_limit_eur::text AS credit_limit_eur FROM agencies WHERE type='sub' AND $1::uuid IS NOT NULL AND ($2::text = '' OR name ILIKE '%' || $2 || '%') ORDER BY name,id\","
    ]
  ]
};
