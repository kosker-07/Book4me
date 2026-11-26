// Mutation M92 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M92",
  "what": "The supplier circuit breaker never opens: consecutive failures keep calling Hotelbeds and the search pays the supplier timeout every time",
  "expect": [
    "S4-002"
  ],
  "tests": [
    "tests/server/supplier-circuit-breaker.test.ts",
    "tests/server/hotelbeds-search.integration.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/circuit-breaker.ts",
      "    if (failures >= failureThreshold) {",
      "    if (failures >= failureThreshold && false) {"
    ]
  ]
};
