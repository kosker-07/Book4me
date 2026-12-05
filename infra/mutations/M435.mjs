// Mutation M435 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M435",
  "what": "S1-380 the contract's order is dropped: within one step the amount is deducted before the percent",
  "expect": [
    "S1-380b Sejour: percent before amount"
  ],
  "tests": [
    "tests/server/contract-price.integration.test.ts"
  ],
  "edits": [
    [
      "server/special-offer-pricing.ts",
      "|| Number(a.amount != null) - Number(b.amount != null)",
      "|| Number(b.amount != null) - Number(a.amount != null)"
    ]
  ]
};
