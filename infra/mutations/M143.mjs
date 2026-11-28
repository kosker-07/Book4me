// Mutation M143 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M143",
  "what": "Rezervasyonda ödeme para biriminin teklif anındaki (dondurulmuş) kuru yerine canlı kuru kullan",
  "expect": [
    "N12"
  ],
  "tests": [
    "tests/server/nationality.integration.test.ts",
    "tests/server/cache1b-quote-lock.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "  const payment = await quotedRate(client, paymentCurrency, paymentFxRateId);",
      "  const payment = (await loadFreshRates(client)).get(paymentCurrency)!;"
    ]
  ]
};
