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
      "server/search-flex.ts",
      "  if (nights > (maxStayNights ?? DEFAULT_MAX_STAY_NIGHTS)) return \"MAX_STAY\";",
      "  if (nights > DEFAULT_MAX_STAY_NIGHTS) return \"MAX_STAY\";"
    ]
  ]
};
