// Mutation M317 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M317",
  "what": "Special-offer seal leaks to resellers: a cross-DMC tour reports specialOffer (S1-311a goes green where it must be hidden)",
  "expect": [
    "S1-311a"
  ],
  "tests": [
    "tests/server/tour-sale.integration.test.ts"
  ],
  "edits": [
    [
      "server/tour-sale.ts",
      "      specialOffer: tourSealVisible(r.special_offer === true, String(r.owner_agency_id), scope.buyerDmcId),",
      "      specialOffer: r.special_offer === true,"
    ]
  ]
};
