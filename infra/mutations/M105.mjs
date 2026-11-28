// Mutation M105 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M105",
  "what": "Contract maximum-stay override ignored: every contract falls back to the 21-night default",
  "expect": [
    "X13"
  ],
  "tests": [
    "tests/server/occupancy-booking.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "        const reason = stayRestriction(r.nights[0], stay.checkIn, stay.checkOut, r.contract_max_stay_nights);",
      "        const reason = stayRestriction(r.nights[0], stay.checkIn, stay.checkOut, null);"
    ]
  ]
};
