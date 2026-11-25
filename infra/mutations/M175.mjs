// Mutation M175 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M175",
  "what": "Değişiklik ikinci imzayı istesin: onay sonrası kapıları sözleşme sürümünden yeniden hesapla",
  "expect": [
    "S1-045a"
  ],
  "tests": [
    "tests/server/dmc-contract-update.integration.test.ts"
  ],
  "edits": [
    [
      "server/onboarding-routes.ts",
      "     WHERE agency_id = $1 AND admin_approved = false`, [agencyId]);",
      "     WHERE agency_id = $1`, [agencyId]);"
    ]
  ]
};
