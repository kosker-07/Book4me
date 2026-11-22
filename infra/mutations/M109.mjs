// Mutation M109 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M109",
  "what": "CRM 360 rates are rounded to 3 decimals instead of 4, so look-to-book and cancellation rate drift",
  "expect": [
    "S1-180"
  ],
  "tests": [
    "tests/server/crm-360.integration.test.ts"
  ],
  "edits": [
    [
      "server/crm-360.ts",
      "return (numerator / denominator).toFixed(4);",
      "return (numerator / denominator).toFixed(3);"
    ]
  ]
};
