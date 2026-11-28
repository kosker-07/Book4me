// Mutation M398 - one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M398",
  "what": "Sales report agencyId filter drops the visibility guard: a DMC can probe another party's bookings",
  "expect": [
    "S1-023x a DMC filtering by another DMC's sub-agency id gets zero rows"
  ],
  "tests": [
    "tests/server/list-filter-api.integration.test.ts"
  ],
  "edits": [
    [
      "server/report-routes.ts",
      "($7::uuid IS NULL OR (b.agency_id = $7::uuid AND ($1::boolean OR a.id = $2 OR a.parent_agency_id = $2)))",
      "($7::uuid IS NULL OR b.agency_id = $7::uuid)"
    ]
  ]
};
