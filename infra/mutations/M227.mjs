// Mutation M227 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M227",
  "what": "The stay window check is dropped: an offer discounts every night of the stay, not only the nights inside stay_from..stay_to",
  "expect": [
    "S1 SPO c — a partial stay window discounts only the nights inside stay_from..stay_to"
  ],
  "tests": [
    "tests/server/special-offer-pricing.test.ts"
  ],
  "edits": [
    [
      "server/special-offer-pricing.ts",
      "  if (!inWindow(date, offer.stayFrom, offer.stayTo)) return netMinor;\n",
      ""
    ]
  ]
};
