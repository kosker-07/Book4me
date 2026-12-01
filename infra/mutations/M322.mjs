// Mutation M322 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M322",
  "what": "Router ignores the DMC max tier, so a capped DMC run escalates onto a more expensive provider (S2 A4)",
  "expect": [
    "S2-A4-AC02b the DMC max tier is never exceeded"
  ],
  "tests": [
    "tests/server/ai-router.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/router.ts",
      "    .filter(p => p.enabled && isPaidProvider(p.id) && p.tier >= from && p.tier <= cap)",
      "    .filter(p => p.enabled && isPaidProvider(p.id) && p.tier >= from)"
    ]
  ]
};
