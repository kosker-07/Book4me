// Mutation M3 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M3",
  "what": "Kur yoksa 1 kabul et",
  "expect": [
    "15b"
  ],
  "unit": [
    "winner: an offer without an exchange rate"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/rules.test.ts"
  ],
  "edits": [
    [
      "server/pricing.ts",
      "const rate = c.currency === \"EUR\" ? 1 : eurPerUnit.get(c.currency);",
      "const rate = c.currency === \"EUR\" ? 1 : (eurPerUnit.get(c.currency) ?? 1);"
    ]
  ]
};
