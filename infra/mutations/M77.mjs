// Mutation M77 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M77",
  "what": "Booking history keeps only status changes: the audited interventions are dropped from the timeline",
  "expect": [
    "S1-112a"
  ],
  "tests": [
    "tests/server/booking-history.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "      WHERE l.entity_type = 'booking' AND l.entity_id = $1::text",
      "      WHERE false AND l.entity_type = 'booking' AND l.entity_id = $1::text"
    ]
  ]
};
