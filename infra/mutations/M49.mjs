// Mutation M49 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M49",
  "what": "F6 DMC audit scope bypass",
  "expect": [
    "F6"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/f6-audit.integration.test.ts"
  ],
  "edits": [
    [
      "server/audit-read-routes.ts",
      "actor.role IN ('master_agency','sub_agency') AND (actor.agency_id=$1::uuid OR (own.type='sub' AND own.parent_agency_id=$1::uuid)) AND l.agency_id=actor.agency_id",
      "TRUE"
    ]
  ]
};
