// Mutation M136 — OUT2 (#495): the credit guard is bypassed, so an over-limit API booking is auto-approved.
export default {
  "id": "M136",
  "what": "Credit limit ignored for API bookings: an over-limit booking is auto-approved and takes stock",
  "expect": [
    "S4-009a",
    "S4-009c"
  ],
  "tests": [
    "tests/server/out2-api-booking.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "      const awaitingApproval = await creditExceeded(client, agencyId, formatMinor(q.paymentAmountMinor, fx.paymentMinorUnits), String(fx.payment.eurPerUnit));",
      "      const awaitingApproval = false && await creditExceeded(client, agencyId, formatMinor(q.paymentAmountMinor, fx.paymentMinorUnits), String(fx.payment.eurPerUnit));"
    ]
  ]
};
