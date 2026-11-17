// Mutation M2 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M2",
  "what": "En yüksek fiyatı kazandır",
  "expect": [
    "13"
  ],
  "unit": [
    "winner: lowest normalized total"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/rules.test.ts"
  ],
  "edits": [
    [
      "server/pricing.ts",
      "if (!cur || o.eurCents < cur.eurCents!",
      "if (!cur || o.eurCents > cur.eurCents!"
    ]
  ]
};
