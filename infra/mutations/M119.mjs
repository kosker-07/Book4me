// Mutation M119 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M119",
  "what": "The per-DMC model tier cap is ignored: a run on a model above the cap still calls the model instead of failing closed",
  "expect": [
    "S1-219"
  ],
  "tests": [
    "tests/server/ai-package-tier.test.ts"
  ],
  "edits": [
    [
      "server/ai/runtime.ts",
      "  try { assertModelTier(agent.model, agent.maxModelTier); }",
      "  try { assertModelTier(agent.model, null); }"
    ]
  ]
};
