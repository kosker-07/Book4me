// Mutation M199 — SEARCH-F1: facets count only the current page instead of the whole result set.
export default {
  "id": "M199",
  "what": "Facet sayımları tüm sonuç kümesi yerine yalnızca dönen sayfayı sayar",
  "expect": [
    "F7 facets describe the whole filtered result set, not the returned page"
  ],
  "tests": [
    "tests/server/search-filters.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "    const facetWinners = filteredWinners.slice();",
      "    const facetWinners = filteredWinners.slice(start, start + limit);"
    ]
  ]
};
