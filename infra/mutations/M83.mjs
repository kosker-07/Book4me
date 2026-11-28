// Mutation M83 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M83",
  "what": "Rate-plan memo collapses distinct products: the equivalence-key cache is keyed by hotel_id, so different boards and policies of one hotel share a single key and only the cheapest survives",
  "expect": [
    "SP-T1"
  ],
  "tests": [
    "tests/server/search-perf.integration.test.ts"
  ],
  "edits": [
    [
      "server/search-flex.ts",
      "    let k = keyByRatePlan.get(c.ratePlanId);",
      "    let k = keyByRatePlan.get(c.hotelId);"
    ],
    [
      "server/search-flex.ts",
      "      keyByRatePlan.set(c.ratePlanId, k);",
      "      keyByRatePlan.set(c.hotelId, k);"
    ]
  ]
};
