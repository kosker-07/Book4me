// Mutation M95 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M95",
  "what": "Query-log read loses its operator-only guard: a DMC or sub-agency token reads the system-wide search log",
  "expect": [
    "S4-017-6"
  ],
  "tests": [
    "tests/server/query-log.test.ts"
  ],
  "edits": [
    [
      "server/query-log.ts",
      "queryLogRouter.get(\"/api/admin/query-log\", authenticate, roles(\"system_admin\"), h(async (req, res) => {",
      "queryLogRouter.get(\"/api/admin/query-log\", authenticate, h(async (req, res) => {"
    ]
  ]
};
