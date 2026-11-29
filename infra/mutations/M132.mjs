// Mutation M132 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M132",
  "what": "Bid read skips the anonymiser: the source agency receives the bidding DMC's agency id",
  "expect": [
    "RR-S1-05"
  ],
  "tests": [
    "tests/server/rr2-bids.integration.test.ts"
  ],
  "edits": [
    [
      "server/rateRelay/routes.ts",
      "  res.json({ items: rows.map(anonymise) });",
      "  res.json({ items: rows.map((row) => ({ ...anonymise(row), bidderAgencyId: row.bidder_agency_id })) });"
    ]
  ]
};
