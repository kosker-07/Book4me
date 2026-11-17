// Mutation M51 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M51",
  "what": "F1 contract scope intersection dropped",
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
      "  const inContract = i.contractServices.includes(module);",
      "  const inContract = true;"
    ]
  ]
};
