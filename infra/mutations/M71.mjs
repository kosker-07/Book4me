// Mutation M71 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M71",
  "what": "Credit reject approves the booking instead (ledger posts before approval)",
  "expect": [
    "S1-034a"
  ],
  "tests": [
    "tests/server/dmc-credit.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "        bookingId, to: \"rejected\", from: [\"awaiting_credit_approval\"], scopeSql: OWN_SUB.replace(\"$X\", \"$4\"), scopeParams: [dmcId],",
      "        bookingId, to: \"approved\", from: [\"awaiting_credit_approval\"], scopeSql: OWN_SUB.replace(\"$X\", \"$4\"), scopeParams: [dmcId],"
    ]
  ]
};
