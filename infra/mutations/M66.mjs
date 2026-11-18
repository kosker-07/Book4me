// Mutation M66 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M66",
  "what": "Signature version link dropped: the gate follows any signed version, so a v1 acceptance carries onto v2",
  "expect": [
    "S1-042c"
  ],
  "tests": [
    "tests/server/dmc-signatures.integration.test.ts"
  ],
  "edits": [
    [
      "server/onboarding-routes.ts",
      "          WHERE c.agency_id = $1 AND c.version = (SELECT max(version) FROM dmc_contracts WHERE agency_id = $1)\n            AND s.side = 'dmc')",
      "          WHERE c.agency_id = $1 AND s.side = 'dmc')"
    ]
  ]
};
