// Mutation M81 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M81",
  "what": "Contract save no longer re-syncs signature gates: an unsigned new version keeps the previous version's contract_signed_* flags",
  "expect": [
    "S1-042c"
  ],
  "tests": [
    "tests/server/dmc-signatures.integration.test.ts"
  ],
  "edits": [
    [
      "server/onboarding-routes.ts",
      "    await syncSignatureGates(client, agencyId); // new version starts unsigned: gates follow the latest version (S1-042c)",
      "    // (mutant) gate sync removed from contract save"
    ]
  ]
};
