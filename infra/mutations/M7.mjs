// Mutation M7 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M7",
  "what": "Stok güncellemesi başarısızsa başka fiyat planına geç",
  "expect": [
    "14"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "    if (updated.rowCount !== 1) throw httpError(409, \"ALLOTMENT_UNAVAILABLE\");",
      "    if (updated.rowCount !== 1) {\n      const alt = await client.query(`UPDATE inventory_daily SET reserved = reserved + $3 WHERE id = (SELECT id FROM inventory_daily WHERE rate_plan_id <> $1 AND stay_date = $2::date AND allotment - reserved >= $3 ORDER BY price LIMIT 1) RETURNING id, price::text AS price`, [ratePlanId, date, rooms]);\n      if (alt.rowCount !== 1) throw httpError(409, \"ALLOTMENT_UNAVAILABLE\");\n      updated.rows[0] = alt.rows[0];\n    }"
    ],
    [
      "server/app.ts",
      "  if (totalMinor !== expectedTotalMinor) throw httpError(409, \"PRICE_CHANGED\");",
      ""
    ]
  ]
};
