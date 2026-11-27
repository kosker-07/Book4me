// Mutation M158 — RR8 (S1-134 / RR-S1-07): the buyer continuity guard is removed, so a rebooking may
// silently change the buyer's sale price, booking number or voucher.
export default {
  "id": "M158",
  "what": "Buyer continuity guard removed: a rebooking may change the sale price, the booking number or the voucher",
  "expect": [
    "RR-S1-07b",
    "RR-S1-07c",
    "RR-S1-07d"
  ],
  "tests": [
    "tests/server/rr8-buyer-continuity.test.ts"
  ],
  "edits": [
    [
      "server/rateRelay/continuity.ts",
      "  const breach = breachOf(before, after);\n  if (breach) fail(breach.field, breach.detail);",
      ""
    ]
  ]
};
