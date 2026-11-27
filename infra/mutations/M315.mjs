// Mutation M315 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M315",
  "what": "Tour search ignores remaining capacity: a full departure is offered and sold (S1-303c goes green where it must be hidden)",
  "expect": [
    "S1-303c"
  ],
  "tests": [
    "tests/server/tour-sale.integration.test.ts"
  ],
  "edits": [
    [
      "server/tour-sale.ts",
      "      WHERE t.active AND t.sale_open AND d.sale_open AND d.booked + $2 <= d.capacity",
      "      WHERE t.active AND t.sale_open AND d.sale_open AND $2 > 0 AND 0 = 0"
    ]
  ]
};
