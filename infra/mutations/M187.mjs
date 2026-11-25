// Mutation M187 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M187",
  "what": "DMC credit row lookup drops the master-agency filter: a sub-agency id answers instead of 404, leaking a different tenant's credit line",
  "expect": [
    "S1-030e"
  ],
  "tests": [
    "tests/server/dmc-credit.integration.test.ts"
  ],
  "edits": [
    [
      "server/onboarding-routes.ts",
      "     FROM agencies WHERE id=$1 AND type='master'`;",
      "     FROM agencies WHERE id=$1`;"
    ]
  ]
};
