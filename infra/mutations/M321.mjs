// Mutation M321 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M321",
  "what": "Router walks the provider list most-expensive first, so a paid DMC run starts on the dearest provider (S2 A4)",
  "expect": [
    "S2-A4-AC01 router uses only enabled paid providers, cheapest first"
  ],
  "tests": [
    "tests/server/ai-router.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/router.ts",
      "    .sort((a, b) => a.costRank - b.costRank || a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));",
      "    .sort((a, b) => b.costRank - a.costRank || a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));"
    ]
  ]
};
