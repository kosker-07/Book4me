// Mutation M11 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M11",
  "what": "Draft sırasında stok düş",
  "expect": [
    "B1",
    "B2"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/v1-flows.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "      if (!asDraft && !awaitingApproval) await reserveNights(",
      "      if (!awaitingApproval) await reserveNights("
    ]
  ]
};
