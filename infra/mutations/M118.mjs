// Mutation M118 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
// Removes the 15:00 comparison so every arrival counts as early (and the previous-night branch is unreachable
// for arrivals after 15:00). S1-212 must catch it.
export default {
  "id": "M118",
  "what": "The 15:00 check-in comparison is gone: an arrival at 15:00 or later is still reported as early",
  "expect": [
    "S1-212"
  ],
  "tests": [
    "tests/server/check-in-time.integration.test.ts"
  ],
  "edits": [
    [
      "server/validation.ts",
      "  if (!arrivalTime || arrivalTime >= HOTEL_CHECK_IN_TIME) return null;",
      "  if (!arrivalTime) return null;"
    ]
  ]
};
