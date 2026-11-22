// Mutation M94 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M94",
  "what": "The cancel-quote scope drops the agency filter for a sub agency: a foreign tenant reads another agency's cancellation fee instead of 404",
  "expect": [
    "S4.10 cancel-quote is tenant scoped: another agency gets 404, never the fee"
  ],
  "tests": [
    "tests/server/cancel-penalty.integration.test.ts"
  ],
  "edits": [
    [
      "server/cancel-penalty-routes.ts",
      "return { sql: \"b.agency_id = $2\", params: [auth.agencyId] as unknown[] };",
      "return { sql: \"true\", params: [auth.agencyId] as unknown[] };"
    ]
  ]
};
