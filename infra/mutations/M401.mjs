// Mutation M401 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M401",
  "what": "S1-115j agency bookings export loses the agency_id scope and leaks other agencies' rows",
  "expect": [
    "S1-115j agency bookings: ?format=csv returns the filtered rows of the JSON list",
    "S1-115j agency bookings: csv and xlsx follow the same status filter as the JSON list",
    "S1-115j agency bookings: export never holds another agency's rows"
  ],
  "tests": [
    "tests/server/export.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "FROM bookings b JOIN hotels h ON h.id = b.hotel_id\n        WHERE b.agency_id = $1\n          AND ($2::text IS NULL OR b.status = $2)\n        ORDER BY b.created_at DESC LIMIT ${format ? exportRowCap() + 1 : 500}\", [req.auth!.agencyId, f.status]);",
      "FROM bookings b JOIN hotels h ON h.id = b.hotel_id\n        WHERE (b.agency_id = $1 OR TRUE)\n          AND ($2::text IS NULL OR b.status = $2)\n        ORDER BY b.created_at DESC LIMIT ${format ? exportRowCap() + 1 : 500}\", [req.auth!.agencyId, f.status]);"
    ]
  ]
}
