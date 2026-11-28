// Mutation M118 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M118",
  "what": "The case list carries the buyer's agency id: the seller sees who bought the booking it is servicing",
  "expect": [
    "S1-187"
  ],
  "tests": [
    "tests/server/crm4c-case-coverage.test.ts"
  ],
  "edits": [
    [
      "server/crm/cases.ts",
      "    id: row.id, bookingId: row.booking_id, subject: row.subject, priority: row.priority, stage: row.stage,",
      "    buyer: row.agency_id, id: row.id, bookingId: row.booking_id, subject: row.subject, priority: row.priority, stage: row.stage,"
    ]
  ]
};
