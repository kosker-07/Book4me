// Mutation M268 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M268",
  "what": "Sales drop alert never fires: the loss-risk signal is silenced",
  "expect": [
    "S1-181a: a sales drop against the previous window raises an alert"
  ],
  "tests": [
    "tests/server/crm-360.integration.test.ts"
  ],
  "edits": [
    [
      "server/crm-360.ts",
      "  const salesAlert = salesDrop >= RISK_MIN_DROP_PERCENT;",
      "  const salesAlert = false;"
    ]
  ]
};
