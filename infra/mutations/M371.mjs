// Mutation M371 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M371",
  "what": "openTo=market ignores seller-wide (hotel_id NULL) allow rules, so a whole-market DMC lists no hotels",
  "expect": [
    "LF1-20 openTo=market matches a seller-wide allow and an active hotel deny hides one hotel"
  ],
  "tests": [
    "tests/server/list-filter-1.integration.test.ts"
  ],
  "edits": [
    [
      "server/hotel-list.ts",
      "        WHERE d.seller_agency_id = h.owner_agency_id AND (d.hotel_id IS NULL OR d.hotel_id = h.id)\n          AND d.effect = 'allow' AND d.active AND d.buyer_agency_id IS NULL)",
      "        WHERE d.seller_agency_id = h.owner_agency_id AND d.hotel_id = h.id\n          AND d.effect = 'allow' AND d.active AND d.buyer_agency_id IS NULL)"
    ]
  ]
};
