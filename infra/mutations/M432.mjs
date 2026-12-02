// Mutation M432 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M432",
  "what": "The tenant assistant builds its own model client again instead of routing through the paid router, so a tenant-commercial run reaches a provider not cleared for its data class",
  "expect": [
    "S2-A4-AC03d"
  ],
  "tests": [
    "tests/server/ai-router.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/agents/tenant.ts",
      "  const routed = options.model || options.apiKey ? null : routedAgentModel(db, {\n    dataClass: dataClassForTools(tools),\n    onLateUsage: attempt => runId\n      ? store.addUsage(runId, attempt.inputTokens ?? 0, attempt.outputTokens ?? 0, attempt.model, attempt.provider)\n      : Promise.resolve(),\n  });",
      "  const routed = null;"
    ],
    [
      "server/ai/agents/tenant.ts",
      "  const model: ModelClient = options.model\n    ?? (options.apiKey ? createModelClient({ ...process.env, AI_PROVIDER: \"anthropic\", ANTHROPIC_API_KEY: options.apiKey }) : routed!.model);",
      "  const model: ModelClient = options.model\n    ?? createModelClient({ ...process.env, ...(options.apiKey ? { ANTHROPIC_API_KEY: options.apiKey } : {}) });"
    ]
  ]
};
