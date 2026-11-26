// Mutation M257 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M257",
  "what": "Operatör plan yazımı READ COMMITTED çalışır: iki eşzamanlı düzenlemeden biri kaybolur ve 409 PLAN_CHANGED gelmez",
  "expect": [
    "AP-6: a concurrent package edit and service edit both survive"
  ],
  "tests": [
    "tests/server/agency-plan.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "    await client.query(\"SET TRANSACTION ISOLATION LEVEL SERIALIZABLE\");\n",
      ""
    ]
  ]
};
