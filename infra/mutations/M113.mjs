// Mutation M113 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M113",
  "what": "Supplier recovery rejects the booking without writing its system booking status history row",
  "expect": [
    "S48B-01"
  ],
  "tests": [
    "tests/server/supplier-booking-state.integration.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/recovery.ts",
      "          `INSERT INTO booking_status_history(booking_id, from_status, to_status, actor_id, note)\n           VALUES ($1, $2, 'rejected', NULL, 'system: supplier recovery — client reference not found')`",
      "          `SELECT $1::uuid AS booking_id, $2::text AS from_status`"
    ]
  ]
};
