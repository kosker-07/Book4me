// Mutation M142 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M142",
  "what": "Rezervasyonda kontrat para biriminin teklif anındaki (dondurulmuş) kuru yerine canlı kuru kullan",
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
      "  const contract = await quotedRate(client, contractCurrency, fxRateId);",
      "  const contract = (await loadFreshRates(client)).get(contractCurrency)!;"
    ]
  ]
};
