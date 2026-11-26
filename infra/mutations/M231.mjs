// Mutation M231 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M231",
  "what": "Operatör plan yazımı READ COMMITTED çalışır: iki eşzamanlı düzenlemeden biri kaybolur",
  "expect": [
    "AP-6: a concurrent package edit and service edit both survive"
  ],
  "tests": [
    "tests/server/agency-plan.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "        await client.query(\"SET TRANSACTION ISOLATION LEVEL SERIALIZABLE\");\n        const agency",
      "        const agency"
    ]
  ]
};
