// Mutation M139 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M139",
  "what": "A re-sync overwrites an operator decision: an approved or rejected supplier match drops back to the re-match result",
  "expect": [
    "S4-012 a re-sync never overrides an operator decision"
  ],
  "tests": [
    "tests/server/map1-mapping.integration.test.ts"
  ],
  "edits": [
    [
      "server/mapping/service.ts",
      "       status = CASE WHEN supplier_hotels.reviewed_at IS NOT NULL THEN supplier_hotels.status ELSE EXCLUDED.status END,",
      "       status = EXCLUDED.status,"
    ]
  ]
};
