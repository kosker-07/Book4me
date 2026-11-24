export default {
 "id": "M161",
 "what": "An approved assistant price change only rewrites bookings.total: the compensating ledger entry is never posted",
 "expect": [
  "S1-174g"
 ],
 "tests": [
  "tests/server/ai3-price-ledger.test.ts"
 ],
 "edits": [
  [
   "server/ai/assistant-actions.ts",
   "  const row = (await db.query(\"SELECT assistant_apply_price_change($1,$2,$3::numeric) AS before_total\",",
   "  const row = (await db.query(\"UPDATE bookings SET total=$3::numeric WHERE id=$1 AND agency_id=$2 RETURNING total AS before_total\","
  ]
 ]
}
