// Mutation M52 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M52",
  "what": "F2 package module matrix ignored by the resolver",
  "expect": [
    "F2"
  ],
  "tests": [
    "tests/server/f2-package-matrix.integration.test.ts",
    "tests/server/finance-ledger.integration.test.ts",
    "tests/server/phase1-api.integration.test.ts"
  ],
  "edits": [
    [
      "server/permissions.ts",
      "  return r.in_contract && r.package_enabled && roleAllows && toggleEnabled;",
      "  return r.in_contract && roleAllows && toggleEnabled;"
    ]
  ]
};
