// Mutation M350 - one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M350",
  "what": "Admin agency active filter is dropped: ?active=false never hides the live agencies",
  "expect": [
    "LF-6 admin agencies filter by type and active; the export matches"
  ],
  "tests": [
    "tests/server/list-filter-api.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "($4::boolean IS NULL OR a.active = $4::boolean)",
      "($4::boolean IS NULL OR TRUE)"
    ]
  ]
};
