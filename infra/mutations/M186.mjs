// Mutation M186 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M186",
  "what": "DMC credit read drops the system-operator check: any authenticated agent can read another agency's credit line",
  "expect": [
    "S1-030d"
  ],
  "tests": [
    "tests/server/dmc-credit.integration.test.ts"
  ],
  "edits": [
    [
      "server/onboarding-routes.ts",
      "onboardingRouter.get(\"/api/operator/dmcs/:id/credit\", authenticate, roles(\"system_admin\"), h(async (req, res) => {",
      "onboardingRouter.get(\"/api/operator/dmcs/:id/credit\", authenticate, h(async (req, res) => {"
    ]
  ]
};
