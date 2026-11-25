// Mutation M119 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M119",
  "what": "The counter-party may move the case: the seller DMC drives a buyer's support case",
  "expect": [
    "S1-187"
  ],
  "tests": [
    "tests/server/crm4c-case-coverage.test.ts"
  ],
  "edits": [
    [
      "server/crm/cases.ts",
      "  if (current.agency_id !== req.auth!.agencyId) throw httpError(404, \"NOT_FOUND\");",
      "  // (mutant) M119: the counter-party may move the case"
    ]
  ]
};
