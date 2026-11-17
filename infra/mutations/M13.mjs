// Mutation M13 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M13",
  "what": "Onaysız rezervasyona voucher üret",
  "expect": [
    "A2",
    "A3"
  ],
  "tests": [
    "tests/server/audit-coverage.integration.test.ts",
    "tests/server/booking.integration.test.ts",
    "tests/server/v1-flows.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "  if (b.status !== \"approved\") throw httpError(409, \"VOUCHER_REQUIRES_APPROVED_BOOKING\", { status: b.status });",
      ""
    ]
  ]
};
