// Mutation M47 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M47",
  "what": "J16c tenant hotel ownership bypass",
  "expect": [
    "J16"
  ],
  "tests": [
    "tests/server/tenant-404-admin-j16c.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "    if (row.owner_agency_id !== scope) throw httpError(404, \"NOT_FOUND\");",
      "    if (false && row.owner_agency_id !== scope) throw httpError(404, \"NOT_FOUND\");"
    ]
  ]
};
