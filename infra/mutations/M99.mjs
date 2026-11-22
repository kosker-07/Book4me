// Mutation M99 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M99",
  "what": "Query analytics demand loses its channel filter: a DMC reads every agency's demand and the operator rows",
  "expect": [
    "S4-018-2"
  ],
  "tests": [
    "tests/server/query-analytics.integration.test.ts"
  ],
  "edits": [
    [
      "server/query-analytics.ts",
      "const DMC_SCOPE = `($3::uuid IS NULL",
      "const DMC_SCOPE = `(TRUE OR $3::uuid IS NULL"
    ]
  ]
};
