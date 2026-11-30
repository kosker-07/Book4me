export default {
 "id": "M397",
 "what": "The price-adjust base ignores earlier adjust entries: a second price change re-reads only the original sale line and double-counts the first adjustment",
 "expect": [
  "S1-174m"
 ],
 "tests": [
  "tests/server/ai3-price-ledger.test.ts"
 ],
 "edits": [
  [
   "server/migrations/197_assistant_price_ledger.sql",
   "   WHERE en.booking_id = p_booking AND en.book_owner_id = book AND en.kind IN ('booking','booking_price_adjust')",
   "   WHERE en.booking_id = p_booking AND en.book_owner_id = book AND en.kind = 'booking'"
  ],
  [
   "server/migrations/197_assistant_price_ledger.sql",
   "   WHERE en.booking_id = p_booking AND en.book_owner_id IS NULL AND en.kind IN ('booking','booking_price_adjust')",
   "   WHERE en.booking_id = p_booking AND en.book_owner_id IS NULL AND en.kind = 'booking'"
  ]
 ]
}
