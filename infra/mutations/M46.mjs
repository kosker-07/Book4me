// Mutation M46 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M46",
  "what": "Booking detail ownership predicate removed",
  "expect": [
    "J16"
  ],
  "tests": [
    "tests/server/tenant-404-admin-j16c.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "    const detail = await bookingDetail(uuidParam(req, \"BOOKING_NOT_FOUND\"), \"b.agency_id = $2\", [req.auth!.agencyId]);",
      "    const detail = await bookingDetail(uuidParam(req, \"BOOKING_NOT_FOUND\"), \"TRUE\", []);"
    ]
  ]
};
