// Mutation M373 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M373",
  "what": "The reserved allowance leaves the remaining-quota math: parallel DMC/sub-agency runs share one allowance (ASSIST-T11)",
  "expect": [
    "ASSIST-T11 parallel DMC and sub-agency runs never exceed the shared quota"
  ],
  "tests": [
    "tests/server/assist-tenant.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/agents/tenant.ts",
      "    const remaining = Math.max(0, quota - Number(used?.n ?? 0) - Number(reserved?.n ?? 0));",
      "    const remaining = Math.max(0, quota - Number(used?.n ?? 0));"
    ]
  ]
};
