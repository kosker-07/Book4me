// Mutation M181 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M181",
  "what": "The critical threshold sweep ignores AI_WORKER=off: the worker starts even when the environment disables AI background work",
  "expect": [
    "S1-205"
  ],
  "tests": [
    "tests/server/ai-ma2-management-assistant.test.ts"
  ],
  "edits": [
    [
      "server/ai/alerts.ts",
      "  if (sweepTimer || process.env.AI_WORKER === \"off\") return;",
      "  if (sweepTimer) return; // (mutant) M181: AI_WORKER=off ignored"
    ]
  ]
};
