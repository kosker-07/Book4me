// Mutation M109 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M109",
  "what": "Residence country is accepted but silently dropped: every booking stores NULL instead of the requested country",
  "expect": [
    "S1-210a"
  ],
  "tests": [
    "tests/server/residence-country.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "         guest.firstName, guest.lastName, guest.email, guest.phone, guest.nationality, adults, children, childAges, guest.operationNote, JSON.stringify(q.roomOccupancies), residenceCountry]);",
      "         guest.firstName, guest.lastName, guest.email, guest.phone, guest.nationality, adults, children, childAges, guest.operationNote, JSON.stringify(q.roomOccupancies), null]);"
    ]
  ]
};
