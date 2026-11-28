// Mutation M82 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M82",
  "what": "Candidate search drifts from the J13d EXPLAIN diagnostic: loadCandidates appends a trailing space to LOAD_CANDIDATES_SQL, so the profiled text is no longer the product's query text",
  "expect": [
    "J13d-T2"
  ],
  "tests": [
    "tests/server/explain-candidates.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "    name: \"b4b_load_candidates\", text: LOAD_CANDIDATES_SQL,",
      "    name: \"b4b_load_candidates\", text: LOAD_CANDIDATES_SQL + \" \","
    ]
  ]
};
