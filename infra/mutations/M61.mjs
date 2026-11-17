// Mutation M61 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M61",
  "what": "Oversell kill-check removed: allotment guard accepts any remaining stock",
  "expect": [
    "D1"
  ],
  "tests": [
    "tests/server/cross-dmc-concurrency.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "        WHERE rate_plan_id = $1 AND stay_date = $2::date AND allotment - reserved >= $3",
      "        WHERE rate_plan_id = $1 AND stay_date = $2::date AND allotment - reserved >= 0"
    ]
  ]
};
