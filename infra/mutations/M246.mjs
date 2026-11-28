// Mutation M246 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M246",
  "what": "Manuel alış saati uçuş değişiminde inceleme bayrağı taşımaz (S1-265)",
  "expect": [
    "S1-265 pick-up is suggested, a manual value survives a flight change and is flagged for review"
  ],
  "tests": [
    "tests/server/transfer-ops.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-ops-routes.ts",
      "      if (before.pickupSource === \"manual\") pickupReview = true;",
      "      if (false && before.pickupSource === \"manual\") pickupReview = true;"
    ]
  ]
};
