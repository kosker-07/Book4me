// Mutation M406 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M406",
  "what": "S1-353 children charged adult price instead of child band price",
  "expect": [
    "S1-353: Search applies compulsory event supplements to price chain > compulsory gala dinner on 2030-12-31 adds per-person price for adults and children",
    "S1-353: Search applies compulsory event supplements to price chain > child age bands: 6-year-old pays child price, 12-year-old pays teen price"
  ],
  "tests": [
    "tests/server/s1-353-search-quote-supplements.integration.test.ts"
  ],
  "edits": [
    [
      "server/event-supplement-pricing.ts",
      "    total += getChildPrice(supp.childPrices, age);",
      "    total += supp.adultPrice;"
    ]
  ]
};
