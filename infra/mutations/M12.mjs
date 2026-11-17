// Mutation M12 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M12",
  "what": "Draft iptalinde stok iadesi yap",
  "expect": [
    "B2"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/v1-flows.integration.test.ts"
  ],
  "edits": [
    [
      "server/booking-transition.ts",
      "export const CONSUMES_INVENTORY = new Set([\"pending\", \"approved\"]);",
      "export const CONSUMES_INVENTORY = new Set([\"draft\", \"pending\", \"approved\"]);"
    ]
  ]
};
