// Mutation M256 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M256",
  "what": "Uçuş bilgisi değişikliği denetim kaydına yazılmaz",
  "expect": [
    "S1-262a an agency adds the flight number and time after the sale and the change is audited"
  ],
  "tests": [
    "tests/server/trf-sale-1.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-sale-routes.ts",
      "    await audit(client, req.auth!.sub, agencyId, \"transfer_booking.flight_updated\", \"booking\", bookingId, {",
      "    if (false) await audit(client, req.auth!.sub, agencyId, \"transfer_booking.flight_updated\", \"booking\", bookingId, {"
    ]
  ]
};
