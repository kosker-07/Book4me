// Mutation M408 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M408",
  "what": "S1-357 facets count room options instead of hotels",
  "expect": [
    "S1-357 options are cheapest first, facet counts are hotels, foreign tenant options stay out"
  ],
  "tests": [
    "tests/server/search-hotel-group.integration.test.ts"
  ],
  "edits": [
    [
      "server/search-filters.ts",
      "    resultCount: hotelKeys.size,",
      "    resultCount: entries.length,"
    ]
  ]
};
