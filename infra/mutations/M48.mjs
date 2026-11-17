// Mutation M48 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M48",
  "what": "F5 foreign DMC reset bypasses tenant check",
  "expect": [
    "F5"
  ],
  "tests": [
    "tests/server/f5-password-reset.integration.test.ts",
    "tests/server/finance-ledger.integration.test.ts"
  ],
  "edits": [
    [
      "server/password-reset-routes.ts",
      "AND (u.agency_id=$2 OR (a.type='sub' AND a.parent_agency_id=$2))",
      "AND (u.agency_id IS NOT NULL)"
    ]
  ]
};
