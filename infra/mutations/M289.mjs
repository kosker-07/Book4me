// Mutation M289 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M289",
  "what": "Bölge listesi otelin sahibini süzmez, başka operasyonun otel bölgeleri de listelenir (S1-263)",
  "expect": [
    "S1-263e regions come from the owner's hotels and pick-up rules only"
  ],
  "tests": [
    "tests/server/transfer-ops.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-ops-routes.ts",
      "       SELECT location AS region FROM hotels WHERE owner_agency_id = $1",
      "       SELECT location AS region FROM hotels WHERE $1::uuid IS NOT NULL"
    ]
  ]
};
