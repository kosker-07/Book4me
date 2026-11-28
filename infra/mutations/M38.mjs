// Mutation M38 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M38",
  "what": "FX cache invalidation disabled",
  "expect": [
    "S1-097 J13 FX cache invalidates after rate update"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/fx-cache.test.ts"
  ],
  "edits": [
    [
      "server/fx.ts",
      "export function invalidateFreshRatesCache(): void { cachedRates = null; inflightRates = null; }",
      "export function invalidateFreshRatesCache(): void { /* stale cache */ }"
    ]
  ]
};
