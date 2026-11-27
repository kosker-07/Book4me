// Mutation M355 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M355",
  "what": "Başka acentenin satışı sahibine fiyatıyla gösterilir: iade/maskeleme kaldırılır (ASSIST-T9)",
  "expect": [
    "ASSIST-T9 a row sold by another agency hides that seller's price and name"
  ],
  "tests": [
    "tests/server/assist-tenant.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/tools/tenant-assistant.ts",
      "  CASE WHEN b.agency_id=$1 THEN b.total::text END AS total, b.currency,",
      "  b.total::text AS total, b.currency,"
    ]
  ]
};
