// Mutation M75 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M75",
  "what": "S1.11 minimum query length guard dropped (blank search allowed)",
  "expect": [
    "S1-110c"
  ],
  "tests": [
    "tests/server/global-search.integration.test.ts"
  ],
  "edits": [
    [
      "server/workspace-routes.ts",
      "    if (q.length < MIN_QUERY) throw httpError(400, \"SEARCH_QUERY_TOO_SHORT\");",
      "    /* length guard removed */"
    ]
  ]
};
