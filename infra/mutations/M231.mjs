// Mutation M231 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M231",
  "what": "Operatör plan yazımı acente satırını kilitlemez: iki eşzamanlı düzenlemeden biri kaybolur",
  "expect": [
    "AP-6: a concurrent package edit and service edit both survive"
  ],
  "tests": [
    "tests/server/agency-plan.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "      \"SELECT id, type, package_id, contract_services FROM agencies WHERE id = $1 FOR UPDATE\", [id])).rows[0];",
      "      \"SELECT id, type, package_id, contract_services FROM agencies WHERE id = $1\", [id])).rows[0];"
    ]
  ]
};
