// Mutation M407 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M407",
  "what": "S1-356 hotel cards group by hotel id instead of hotels.group_key (same hotel from two DMCs splits)",
  "expect": [
    "S1-356 one card per hotel group: same hotel from two owners once, price order, hotel total is lowest option, hotel paging, option totals"
  ],
  "tests": [
    "tests/server/search-hotel-group.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "      const groupKey = row.hotel_group_key || row.hotel_id;",
      "      const groupKey = row.hotel_id;"
    ]
  ]
};
