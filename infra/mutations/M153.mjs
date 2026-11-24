// Mutation M153 — ADAPT1 (#603): the mock supplier stops detecting a moved price and books the same
// client reference twice. S4-001b and S4-001c must turn red.
export default {
  "id": "M153",
  "what": "Supplier adapter contract guards dropped: a price moved after search is reported UNCHANGED and one client reference books twice",
  "expect": [
    "S4-001b",
    "S4-001c"
  ],
  "tests": [
    "tests/server/supplier-adapter-contract.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/mock/index.ts",
      "      if (offer.priceMinor !== input.expectedPriceMinor) {",
      "      if (false && offer.priceMinor !== input.expectedPriceMinor) {"
    ],
    [
      "server/suppliers/mock/index.ts",
      "      if (existing) return { supplierRef: existing.supplierRef };",
      "      if (false && existing) return { supplierRef: existing.supplierRef };"
    ]
  ]
};
