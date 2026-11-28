// Mutation M245 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M245",
  "what": "İş sorgusu kiracı kapsamını yok sayar (S1-268)",
  "expect": [
    "S1-268 the module gate and the tenant scope protect every job route"
  ],
  "tests": [
    "tests/server/transfer-ops.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-ops-routes.ts",
      "AND ($2::uuid IS NULL OR j.owner_agency_id = $2::uuid)",
      "AND ($2::uuid IS NULL OR TRUE)"
    ]
  ]
};
