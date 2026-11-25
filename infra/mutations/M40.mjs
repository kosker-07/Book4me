// Mutation M40 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M40",
  "what": "Remove DMC subagency ownership predicate",
  "expect": [
    "J16"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/tenant-404-admin-j16c.integration.test.ts"
  ],
  "edits": [
    [
      "server/dmc-routes.ts",
      "SELECT id,name,active,parent_agency_id,can_load_products,credit_limit_eur::text AS credit_limit_eur,payment_terms_days FROM agencies WHERE id=$1 AND type='sub' AND parent_agency_id=$2",
      "SELECT id,name,active,parent_agency_id,can_load_products,credit_limit_eur::text AS credit_limit_eur,payment_terms_days FROM agencies WHERE id=$1 AND type='sub' AND ($2::uuid IS NOT NULL)"
    ]
  ]
};
