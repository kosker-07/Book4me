export default {
 "id": "M162",
 "what": "Price write and ledger post are no longer one statement: a failing ledger insert still commits the new total",
 "expect": [
  "S1-174k"
 ],
 "tests": [
  "tests/server/ai3-price-ledger.test.ts"
 ],
 "edits": [
  [
   "server/ai/assistant-actions.ts",
   "  const row = (await db.query(\"SELECT assistant_apply_price_change($1,$2,$3::numeric) AS before_total\",\n    [approval.payload.bookingId, tenantId, total])).rows[0];",
   "  const row = (await db.query(\"UPDATE bookings SET total=$3::numeric WHERE id=$1 AND agency_id=$2 RETURNING total AS before_total\",\n    [approval.payload.bookingId, tenantId, total])).rows[0];\n  try { await db.query(\"SELECT assistant_apply_price_change($1,$2,$3::numeric)\", [approval.payload.bookingId, tenantId, total]); } catch { /* swallowed */ }"
  ]
 ]
}
