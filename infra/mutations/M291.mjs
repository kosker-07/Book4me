// Mutation M291 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M291",
  "what": "Pasif transfer ürünü satışta kalır (S1-254)",
  "expect": [
    "S1-254t-b withdrawing a product empties the search and refuses an older quote, the existing booking stays"
  ],
  "tests": [
    "tests/server/trf-publish-1.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-sale.ts",
      "      WHERE c.owner_agency_id = $1 AND p.status = 'active'",
      "      WHERE c.owner_agency_id = $1"
    ]
  ]
};
