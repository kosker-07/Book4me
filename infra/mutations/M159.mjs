// Mutation M159 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
// The lock must take the lowest comparable valid total cost (S1-134). This mutation drops that check,
// so the source agency can lock any eligible bid.
export default {
  "id": "M159",
  "what": "The lock accepts any eligible bid instead of only the lowest comparable valid one",
  "expect": [
    "RR-S1-07b"
  ],
  "tests": [
    "tests/server/rr2-bids.integration.test.ts"
  ],
  "edits": [
    [
      "server/rateRelay/bids.ts",
      "    if (chosenEur !== lowestEur) return { status: \"not_lowest\" as const };",
      "    if (false && chosenEur !== lowestEur) return { status: \"not_lowest\" as const };"
    ]
  ]
};
