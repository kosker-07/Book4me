// Mutation M65 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M65",
  "what": "Scope subset check dropped: a contract may name services outside the four the spec allows",
  "expect": [
    "S1-041b"
  ],
  "tests": [
    "tests/server/dmc-contract.integration.test.ts"
  ],
  "edits": [
    [
      "server/onboarding-routes.ts",
      "  else if (services.some((s: string) => !(SERVICES as readonly string[]).includes(s))) fields.services = \"UNKNOWN_SERVICE\";",
      "  /* scope subset check removed */"
    ]
  ]
};
