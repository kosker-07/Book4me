// Mutation M423 — S1-174n. Restores the old `posted = 0` early return: a price change that follows a zero
// receivable posts nothing, so the ledger stops following bookings.total.
export default {
  "id": "M423",
  "what": "The price-adjust function skips the entry whenever the posted balance is zero, so a change after a zero price never reaches the ledger",
  "expect": [
    "S1-174n a price change after a zero price still posts its ledger entry (sub branch)",
    "S1-174n a price change after a zero price still posts in the operator book (marketplace branch)"
  ],
  "tests": [
    "tests/server/ai3-price-ledger.test.ts"
  ],
  "edits": [
    [
      "server/migrations/197_assistant_price_ledger.sql",
      "  IF NOT coalesce(has_sale, false) THEN RETURN NULL; END IF;",
      "  IF posted = 0 THEN RETURN NULL; END IF;"
    ]
  ]
};
