// Mutation M158 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
// The current cost must keep exact minor units (S1-134). This mutation restores the float conversion
// the review rejected: 1.15 * 100 = 114.99999999999999 is not a safe integer, so a valid booking is refused.
export default {
  "id": "M158",
  "what": "Current cost is scaled with a float multiply instead of parseMinor, so cents drift and valid bookings are refused",
  "expect": [
    "RR-S1-02b"
  ],
  "tests": [
    "tests/server/rr2-bids.integration.test.ts"
  ],
  "edits": [
    [
      "server/rateRelay/routes.ts",
      "    amountMinor: parseMinor(booking.total, costDigits), currency: String(booking.currency).trim(), digits: costDigits",
      "    amountMinor: Number(booking.total) * 100, currency: String(booking.currency).trim(), digits: costDigits"
    ]
  ]
};
