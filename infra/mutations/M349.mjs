// Mutation M349 - one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M349",
  "what": "Credit approvals drop the requested sub-agency: ?agencyId= of another sub-agency answers its rows",
  "expect": [
    "LF-4 credit approvals filter by date range and sub-agency, export follows"
  ],
  "tests": [
    "tests/server/list-filter-api.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "          AND ($2::uuid IS NULL OR b.agency_id = $2)",
      "          AND ($2::uuid IS NULL OR TRUE)"
    ]
  ]
};
