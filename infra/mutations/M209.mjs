// Mutation M209 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M209",
  "what": "Back-office booking scope drops the hotel-owner filter: a foreign booking id answers 200 instead of the same 404 as a missing id",
  "expect": [
    "S1-002 foreign booking id answers like a missing id on detail, voucher and proforma",
    "S1-001 DMC panel sees only its own sub-agencies, bookings and audit rows"
  ],
  "tests": [
    "tests/server/tenant-scope-s1-001-003.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      ": { sql: \"EXISTS (SELECT 1 FROM hotels hs WHERE hs.id = b.hotel_id AND hs.owner_agency_id = $X) AND b.status <> 'awaiting_credit_approval'\"",
      ": { sql: \"($X::uuid IS NOT NULL) AND b.status <> 'awaiting_credit_approval'\""
    ]
  ]
};
