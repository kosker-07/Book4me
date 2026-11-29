// Mutation M6 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M6",
  "what": "Aramaya envanter UPDATE'i ekle",
  "expect": [
    "01"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "    res.json({\n      results: [...results, ...supplierResults],\n      facets,\n      pagination: { page, limit, total: filteredWinners.length, hasMore: start + limit < filteredWinners.length },",
      "    await pool.query(\"UPDATE inventory_daily SET reserved = reserved + 1 WHERE reserved < allotment\");\n    res.json({\n      results: [...results, ...supplierResults],\n      facets,\n      pagination: { page, limit, total: filteredWinners.length, hasMore: start + limit < filteredWinners.length },",
    ]
  ]
};
