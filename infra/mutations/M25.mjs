// Mutation M25 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M25",
  "what": "Kredi onayı beklerken stok düş",
  "expect": [
    "C1"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/dmc-credit.integration.test.ts",
    "tests/server/v1-flows.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "      if (!asDraft && !awaitingApproval) await reserveNights(",
      "      if (!asDraft) await reserveNights("
    ]
  ]
};
