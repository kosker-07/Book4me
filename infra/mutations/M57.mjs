// Mutation M57 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M57",
  "what": "F1 user grant widens the role template (S1.6 boundary)",
  "expect": [
    "F1"
  ],
  "tests": [
    "tests/server/f1-permissions.test.ts",
    "tests/server/f1-session-revocation.integration.test.ts",
    "tests/server/finance-ledger.integration.test.ts",
    "tests/server/phase1-api.integration.test.ts"
  ],
  "edits": [
    [
      "server/permissions.ts",
      "  const roleAllows = inRole;",
      "  const roleAllows = i.userPermission === true ? true : inRole;"
    ],
    [
      "server/permissions.ts",
      "  const roleAllows = r.role_allows;",
      "  const roleAllows = userPermission === true ? true : r.role_allows;"
    ]
  ]
};
