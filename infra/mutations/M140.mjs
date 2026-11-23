// Mutation M140 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M140",
  "what": "The supplier TEST sale drops the exact margin chain and multiplies in binary float: net 4.30 at 5 % sells 4.51 instead of 4.52, net 1.15 at 10 % sells 1.26 instead of 1.27",
  "expect": [
    "S4-004a-1",
    "S4-004a-2"
  ],
  "tests": [
    "tests/server/in3-margin-chain.integration.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/hotelbeds/search.ts",
      "  const totalMinor = priceMarketplaceChain(parseMinor(net, 2), markupPercent, 0).saleMinor;",
      "  const totalMinor = Math.round(net * (1 + markupPercent / 100) * 100);"
    ]
  ]
};
