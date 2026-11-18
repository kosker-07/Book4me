// Mutation M74 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M74",
  "what": "S1.11 master agency scope no longer includes its sub-agencies",
  "expect": [
    "S1-110a"
  ],
  "tests": [
    "tests/server/global-search.integration.test.ts"
  ],
  "edits": [
    [
      "server/workspace-routes.ts",
      "    return { sql: \"(b.agency_id = $3 OR a.parent_agency_id = $3)\", params: [req.auth!.agencyId] as unknown[] };",
      "    return { sql: \"b.agency_id = $3\", params: [req.auth!.agencyId] as unknown[] };"
    ]
  ]
};
