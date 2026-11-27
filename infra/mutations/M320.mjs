// Mutation M320 — the region deny list is ignored: the supplier is queried for a denied destination.
export default {
  "id": "M320",
  "what": "Supplier region deny list ignored: a denied destination still reaches the supplier (S4-051)",
  "expect": [
    "S4-051a"
  ],
  "tests": [
    "tests/server/supplier-query-limits.integration.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/limits.ts",
      "if (region && limits.denyRegions.includes(region)) return { allowed: false, limits, reason: \"REGION_DENIED\" };",
      ""
    ]
  ]
};
