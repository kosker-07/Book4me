// Mutation M93 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M93",
  "what": "The owner-only approval check always passes: a back-office user can approve a loss-making action",
  "expect": [
    "S1-204"
  ],
  "tests": [
    "tests/server/ai-ma1.test.ts"
  ],
  "edits": [
    [
      "server/ai/approvals.ts",
      "  if (!approval.owner_only) return true;",
      "  if (true) return true; // (mutant) M93: owner-only guard removed"
    ]
  ]
};
