// Mutation M207 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M207",
  "what": "DMC sub-agency list drops the parent filter: a DMC reads every tenant's sub-agencies",
  "expect": [
    "S1-001 DMC panel sees only its own sub-agencies, bookings and audit rows"
  ],
  "tests": [
    "tests/server/tenant-scope-s1-001-003.integration.test.ts"
  ],
  "edits": [
    [
      "server/dmc-routes.ts",
      "WHERE type='sub' AND parent_agency_id=$1 AND ($2::text",
      "WHERE type='sub' AND ($1::uuid IS NOT NULL) AND ($2::text"
    ]
  ]
};
