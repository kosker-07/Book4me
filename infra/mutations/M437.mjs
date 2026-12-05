// Mutation M437 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M437",
  "what": "S1-352 event supplement adult price band below max child price not rejected",
  "expect": [
    "adult price below max child band"
  ],
  "tests": [
    "tests/server/s1-352-event-supplements.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "adultPrice < maxChildPrice",
      "adultPrice > maxChildPrice"
    ]
  ]
};
