// Mutation M405 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M405",
  "what": "S1-353 event supplement applied to nights outside the event date range",
  "expect": [
    "S1-353: Search applies compulsory event supplements to price chain > supplement applies only to nights within event date range",
    "S1-353: Search applies compulsory event supplements to price chain > multi-day event supplement applies to all nights in range"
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
