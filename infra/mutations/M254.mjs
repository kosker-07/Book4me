// Mutation M254 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M254",
  "what": "Taslak transfer ürünü de satışa açılır",
  "expect": [
    "S1-260c a date outside the upload window, a vehicle too small for the pax and a draft product are not offered"
  ],
  "tests": [
    "tests/server/trf-sale-1.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-sale.ts",
      "WHERE c.owner_agency_id = $1 AND p.status = 'active'",
      "WHERE c.owner_agency_id = $1 AND p.status <> 'archived'"
    ]
  ]
};
