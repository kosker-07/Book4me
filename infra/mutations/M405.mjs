// Mutation M405 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M405",
  "what": "S1-353 event supplement applied to nights outside the event date range",
  "expect": [
    "supplement applies only to nights within event date range",
    "multi-day event supplement applies to all nights in range"
  ],
  "tests": [
    "tests/server/s1-353-search-quote-supplements.integration.test.ts"
  ],
  "edits": [
    [
      "server/event-supplement-pricing.ts",
      "      if (night.date >= eventStart && night.date <= eventEnd) {",
      "      if (true) {"
    ]
  ]
};
