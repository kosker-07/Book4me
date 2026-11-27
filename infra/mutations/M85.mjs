// Mutation M85 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M85",
  "what": "S1-021 stop-sale is ignored by search: the hotel_stop_sales NOT EXISTS filter is dropped, so a stopped night is offered again",
  "expect": [
    "S1-021-SS1"
  ],
  "tests": [
    "tests/server/stop-sale.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "            AND NOT EXISTS (SELECT 1 FROM hotel_stop_sales ss\n                             WHERE ss.hotel_id = h.id AND (ss.room_id IS NULL OR ss.room_id = r.id)\n                               AND d.stay_date BETWEEN ss.from_date AND ss.to_date)",
      "            AND true"
    ]
  ]
};
