// Mutation M137 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M137",
  "what": "The sale gate ignores a frozen match: a hotel whose supplier mapping is frozen stays sellable",
  "expect": [
    "S4-015a"
  ],
  "tests": [
    "tests/server/map2-suspicious.integration.test.ts"
  ],
  "edits": [
    [
      "server/mapping/service.ts",
      "    \"SELECT status FROM supplier_hotels WHERE hotel_id = $1 AND status IN ('pending', 'frozen') ORDER BY status LIMIT 1\",\n",
      "    \"SELECT status FROM supplier_hotels WHERE hotel_id = $1 AND status IN ('pending') ORDER BY status LIMIT 1\",\n"
    ]
  ]
};
