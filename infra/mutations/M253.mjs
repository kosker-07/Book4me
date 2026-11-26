// Mutation M253 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M253",
  "what": "Transfer fiyat zincirinde alıcı marjını düşür (net + platform marjı satılır)",
  "expect": [
    "S1-260b the sale price is net + platform margin + the DMC's buyer markup, not the raw net"
  ],
  "tests": [
    "tests/server/trf-sale-1.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-sale-routes.ts",
      "  const buyerMarkup = buyerMarkupFor(scope);",
      "  const buyerMarkup = \"0\";"
    ]
  ]
};
