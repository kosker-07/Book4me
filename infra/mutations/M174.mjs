// Mutation M174 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M174",
  "what": "Onay öncesi sözleşme değişikliğini kabul et (S1-045 onay kilidini kaldır)",
  "expect": [
    "S1-045c"
  ],
  "tests": [
    "tests/server/dmc-contract-update.integration.test.ts"
  ],
  "edits": [
    [
      "server/onboarding-routes.ts",
      "    if (!dmc.rows[0].admin_approved) throw httpError(409, \"CONTRACT_NOT_APPROVED\");",
      "    if (false) throw httpError(409, \"CONTRACT_NOT_APPROVED\");"
    ]
  ]
};
