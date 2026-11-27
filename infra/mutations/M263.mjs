// Mutation M263 - one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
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
      "WHERE type='sub' AND parent_agency_id=$1 AND ",
      "WHERE type='sub' AND $1::uuid IS NOT NULL AND "
    ]
  ]
};
