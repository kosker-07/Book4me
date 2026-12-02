// Mutation M378 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M378",
  "what": "The router's data-class filter is dropped: a guest-personal request reaches a provider cleared only for tenant-commercial data",
  "expect": [
    "S2-A4-T05g",
    "S2-A4-T05h"
  ],
  "tests": [
    "tests/server/ai-router.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/router.ts",
      "    .filter(p => p.dataClasses.includes(dataClass))",
      "    .filter(p => true)"
    ]
  ]
};
