// Mutation M24 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M24",
  "what": "Rezervasyonda ödeme para birimi kur değişimini kontrol etme",
  "expect": [
    "N12"
  ],
  "tests": [
    "tests/server/nationality.integration.test.ts"
  ],
  "edits": [
    [
      "server/fx-freeze.ts",
      "  if (!payment || payment.historyId !== paymentFxRateId) throw httpError(409, \"PRICE_CHANGED\", { reason: \"FX_RATE_CHANGED\" });",
      ""
    ]
  ]
};
