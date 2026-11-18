// Mutation M35 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M35",
  "what": "Owner digest uses hardcoded AI Center fallback",
  "expect": [
    "OW6"
  ],
  "tests": [
    "tests/server/ai-owner.integration.test.ts",
    "tests/server/booking.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/owner-notify.ts",
      "const centerUrl=process.env.AI_CENTER_URL?.trim();",
      "const centerUrl=process.env.AI_CENTER_URL?.trim()||\"https://aget.bed4book.com\";"
    ]
  ]
};
