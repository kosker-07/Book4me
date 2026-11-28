// Mutation M18 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M18",
  "what": "Voucher otel adını konumla değiştir",
  "expect": [
    "A2"
  ],
  "tests": [
    "tests/server/audit-coverage.integration.test.ts",
    "tests/server/booking.integration.test.ts",
    "tests/server/v1-flows.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "bookingNo: b.booking_no, status: b.status, hotelName: b.hotel_name ?? \"\",",
      "bookingNo: b.booking_no, status: b.status, hotelName: b.hotel_location ?? \"\","
    ]
  ]
};
