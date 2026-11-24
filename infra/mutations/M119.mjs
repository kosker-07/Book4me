// Mutation M119 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M119",
  "what": "RR3 revenue share: the odd minor unit leaks to the DMC (ceil instead of floor) and the operator is treated as a DMC (50/50 instead of 100%)",
  "expect": [
    "S1-133"
  ],
  "tests": [
    "tests/server/rr3-revenue-share.test.ts"
  ],
  "edits": [
    [
      "server/rateRelay/revenueShare.ts",
      "  if (input.actor === \"OPERATOR\") return { operatorMinor: amountMinor, dmcMinor: 0 };",
      "  if (input.actor === \"OPERATOR\" && false) return { operatorMinor: amountMinor, dmcMinor: 0 };"
    ],
    [
      "server/rateRelay/revenueShare.ts",
      "    const dmcMinor = Math.floor(amountMinor / DMC_DIVISOR);",
      "    const dmcMinor = Math.ceil(amountMinor / DMC_DIVISOR);"
    ]
  ]
};
