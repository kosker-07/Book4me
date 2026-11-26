// Mutation M232 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M232",
  "what": "Plan rotası sözleşme kapsamını MODULES ile doğrular: finance gibi arka ofis modülleri sözleşme servisi olarak yazılır",
  "expect": [
    "AP-7: contract services are the four commercial services only (S1.5 step 2)"
  ],
  "tests": [
    "tests/server/agency-plan.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "!(CONTRACT_SERVICES as readonly string[]).includes(m as string)",
      "!MODULES.includes(m as Module)"
    ]
  ]
};
