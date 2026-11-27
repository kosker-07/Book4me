// Mutation M313 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M313",
  "what": "Cancellation term boundary flipped: a departure exactly on the term day is charged nothing (S1-305b loses its fee)",
  "expect": [
    "S1-305b"
  ],
  "tests": [
    "tests/server/tour-sale.integration.test.ts"
  ],
  "edits": [
    [
      "server/tour-sale.ts",
      "  const match = sorted.find((t) => daysLeft <= t.daysBefore);",
      "  const match = sorted.find((t) => daysLeft < t.daysBefore);"
    ]
  ]
};
