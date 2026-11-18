// Mutation M9 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M9",
  "what": "Alt acenteye onaylı rezervasyon iptali aç",
  "expect": [
    "11b"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "bookingId, to: \"cancelled\", from: [\"draft\", \"awaiting_credit_approval\", \"pending\"], scopeSql: \"b.agency_id = $4\"",
      "bookingId, to: \"cancelled\", from: [\"draft\", \"awaiting_credit_approval\", \"pending\", \"approved\"], scopeSql: \"b.agency_id = $4\""
    ]
  ]
};
