// Mutation M348 - one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M348",
  "what": "Ledger kind filter is dropped: the book ignores ?kind= and returns every kind",
  "expect": [
    "LF-1 ledger kind and currency narrow the entries; a malformed value is a 400"
  ],
  "tests": [
    "tests/server/list-filter-api.integration.test.ts"
  ],
  "edits": [
    [
      "server/finance-routes.ts",
      "        AND ($5::text IS NULL OR e.kind = $5) AND ($6::text IS NULL OR e.currency = $6)",
      "        AND ($6::text IS NULL OR e.currency = $6)"
    ]
  ]
};
