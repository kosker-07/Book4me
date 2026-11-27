// Mutation M369 — the shared ledger loses its transfer branch: approving a transfer posts nothing.
export default {
  "id": "M369",
  "what": "ledger_post_booking drops the transfer branch, so approving a transfer sale posts no journal (#933 rejection 1)",
  "expect": [
    "S1-261k approving a transfer posts one balanced journal: net to the seller, margin to the platform",
    "S1-261l a transfer cancelled inside its penalty window reverses the sale and posts the penalty"
  ],
  "tests": [
    "tests/server/trf-sale-1.integration.test.ts"
  ],
  "edits": [
    [
      "server/migrations/181_ledger_transfer_branch.sql",
      "  IF EXISTS (SELECT 1 FROM public.bookings WHERE id = p_booking AND kind = 'transfer') THEN",
      "  IF false THEN"
    ]
  ]
};
