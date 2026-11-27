// Mutation M272 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M272",
  "what": "Kendi alan adı doğrulanmasa da dağıtılır: adres kuralındaki verified_at koşulu düşürülür",
  "expect": [
    "S1-048b: right and switch on, but an unverified domain keeps the standard address"
  ],
  "tests": [
    "tests/server/dmc-own-domain.integration.test.ts"
  ],
  "edits": [
    [
      "server/onboarding-routes.ts",
      "  if (ownDomain.right && ownDomain.enabled && ownDomain.verified && ownDomain.domain) return ownDomain.domain;",
      "  if (ownDomain.right && ownDomain.enabled && ownDomain.domain) return ownDomain.domain;"
    ]
  ]
};
