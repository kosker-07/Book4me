// Mutation M316 — the Special Offer seal lands on the BED4BOOK product instead of the DMC's own product (S1-259).
export default {
  "id": "M316",
  "what": "Özel Teklif mührü BED4BOOK ürününe basılır, DMC'nin kendi ürününe basılmaz (S1-259)",
  "expect": [
    "S1-259a a DMC-own product published to its own sub-agency carries the Special Offer seal in search"
  ],
  "tests": [
    "tests/server/resale-seal.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "            (s.source = 'publication' AND h.owner_agency_id = buyer.parent_agency_id AND NOT oa.is_platform_owner) AS special_offer_seal,\n",
      "            (s.source = 'publication' AND h.owner_agency_id = buyer.parent_agency_id AND oa.is_platform_owner) AS special_offer_seal,\n"
    ]
  ]
};
