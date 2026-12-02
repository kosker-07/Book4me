// Mutation M375 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M375",
  "what": "The run budget counts platform-wide spend of the agent id again, so a platform run starves a tenant run (ASSIST-T13)",
  "expect": [
    "ASSIST-T13 platform-wide spend of the agent id does not stop a tenant run"
  ],
  "tests": [
    "tests/server/assist-tenant.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/agents/tenant.ts",
      "    return await runAgent({ store: trackingStore, model, onNoProvider: () => raiseNoProviderAlert(db) }, agent, { tenantId, trigger: input.trigger, prompt: input.prompt });",
      "    return await runAgent({ store: pgRunStore(db), model, onNoProvider: () => raiseNoProviderAlert(db) }, agent, { tenantId, trigger: input.trigger, prompt: input.prompt });"
    ]
  ]
};
