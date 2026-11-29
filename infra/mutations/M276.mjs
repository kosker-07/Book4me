// Mutation M276 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M276",
  "what": "Onaylanmamış DMC de sözleşmeyi yerinde değiştirebilir (S1-045)",
  "expect": [
    "S1-045c a DMC that is not approved has no amendment path; a new version still needs both signatures"
  ],
  "tests": [
    "tests/server/dmc-contract-amend.integration.test.ts"
  ],
  "edits": [
    [
      "server/onboarding-routes.ts",
      "    if (!approved) throw httpError(409, \"CONTRACT_NOT_APPROVED\");\n\n    const prev =",
      "\n    const prev ="
    ]
  ]
};
