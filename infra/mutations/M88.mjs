// Mutation M88 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M88",
  "what": "The 24 h auto-cancel cutoff becomes 48 h: a forgotten Hotelbeds test booking stays live at the supplier for a second night",
  "expect": [
    "S4-050-5"
  ],
  "tests": [
    "tests/server/hotelbeds-test-bookings.integration.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/hotelbeds/test-bookings.ts",
      "const MAX_AGE_MS = 24 * 60 * 60 * 1000;",
      "const MAX_AGE_MS = 48 * 60 * 60 * 1000;"
    ]
  ]
};
