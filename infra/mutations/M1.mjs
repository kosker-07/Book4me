// Mutation M1 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M1",
  "what": "İptal/ret stok iadesini kaldır",
  "expect": [
    "11",
    "12"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts"
  ],
  "edits": [
    [
      "server/booking-transition.ts",
      "if (RELEASING.has(opts.to) && CONSUMES_INVENTORY.has(from)) await releaseInventory(client, opts.bookingId);",
      ""
    ]
  ]
};
