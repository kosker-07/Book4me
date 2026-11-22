// Mutation M117 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M117",
  "what": "Guest retention skips the booking_guests name overwrite",
  "expect": [
    "S1-120a"
  ],
  "tests": [
    "tests/server/privacy-retention.integration.test.ts"
  ],
  "edits": [
    [
      "server/privacy/retention.ts",
      "          \"UPDATE booking_guests SET first_name = $2, last_name = $2 WHERE booking_id = $1\",",
      "          \"SELECT 1 WHERE $1::uuid IS NOT NULL AND $2::text IS NOT NULL\","
    ]
  ]
};
