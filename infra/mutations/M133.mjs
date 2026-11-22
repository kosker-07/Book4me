// Mutation M133 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M133",
  "what": "Search loses the pending-mapping filter: a supplier hotel with an unconfirmed mapping is offered for sale",
  "expect": [
    "S4-012"
  ],
  "tests": [
    "tests/server/map1-mapping.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "\n        AND NOT EXISTS (SELECT 1 FROM supplier_hotels sh WHERE sh.hotel_id = h.id AND sh.status IN ('pending', 'frozen'))",
      ""
    ]
  ]
};
