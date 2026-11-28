// Mutation M262 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M262",
  "what": "Sales export drops the seller masking: a buyer of another DMC reads the foreign seller name",
  "expect": [
    "S1-116a DMC sales export never names a foreign buyer and keeps the masking of the screen"
  ],
  "tests": [
    "tests/server/export.integration.test.ts"
  ],
  "edits": [
    [
      "server/report-routes.ts",
      "            CASE WHEN $1::boolean THEN o.name WHEN h.owner_agency_id = $2 THEN 'Own hotel' ELSE 'Marketplace' END AS seller,",
      "            o.name AS seller,"
    ]
  ]
};
