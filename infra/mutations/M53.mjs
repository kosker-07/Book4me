// Mutation M53 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M53",
  "what": "F3 canLoadProducts ignored when patching an alt acente",
  "expect": [
    "F3"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/f3-alt-acente.integration.test.ts",
    "tests/server/finance-ledger.integration.test.ts"
  ],
  "edits": [
    [
      "server/dmc-routes.ts",
      "can_load_products=CASE WHEN $6::boolean IS NULL THEN can_load_products ELSE $6 END,",
      ""
    ]
  ]
};
