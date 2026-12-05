// Mutation M264 — CRM-OPP-VALUE (#873, S1-182): the amount/currency pair is not checked.
// 1. A value without a currency is accepted (create and patch).
// 2. Decimals are not bounded by the currency's minor units.
export default {
  "id": "M264",
  "what": "An opportunity accepts a value without a currency or with more decimals than the currency allows",
  "expect": [
    "S1-182: an amount without a currency is refused",
    "S1-182: decimals follow the currency's minor units"
  ],
  "tests": [
    "tests/server/crm2-pipeline.test.ts"
  ],
  "edits": [
    [
      "server/crm/pipeline.ts",
      "  // S1-182: a deal amount only means something with a currency, and its decimals follow that currency.\n  if (b.value !== undefined && b.value !== null) {\n    if (b.currency === undefined || b.currency === null) throw httpError(400, \"INVALID_OPPORTUNITY\");\n    if (!hasValidDecimals(b.value, b.currency)) throw httpError(400, \"INVALID_OPPORTUNITY\");\n  }",
      "  // mutated: no currency/precision guard on create"
    ],
    [
      "server/crm/pipeline.ts",
      "  if (nextValue !== null && (nextCurrency === null || nextCurrency === undefined))\n    throw httpError(400, \"INVALID_OPPORTUNITY\");\n  if (nextValue !== null && !hasValidDecimals(nextValue, nextCurrency))\n    throw httpError(400, \"INVALID_OPPORTUNITY\");",
      "  // mutated: no currency/precision guard on patch"
    ]
  ]
};
