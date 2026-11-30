// Mutation M401 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M401",
  "what": "S1-115j agency bookings export loses the agency_id scope and leaks other agencies rows",
  "expect": [
    "S1-115j agency bookings: ?format=csv returns the filtered rows of the JSON list",
    "S1-115j agency bookings: csv and xlsx follow the same status filter as the JSON list"
  ],
  "tests": [
    "tests/server/export.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "WHERE b.agency_id = $1 ORDER BY b.created_at DESC LIMIT ${format ? exportRowCap() + 1 : 500}`, [req.auth!.agencyId]);",
      "WHERE 1=1 ORDER BY b.created_at DESC LIMIT ${format ? exportRowCap() + 1 : 500}`, [req.auth!.agencyId]);"
    ]
  ]
}
