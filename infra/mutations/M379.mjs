// Mutation M379 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M379",
  "what": "The tenant assistant run drops the DMC monthly package gate, so a spent package still spends tokens (ASSIST-T15)",
  "expect": [
    "ASSIST-T15 a tenant assistant run stops with quota_exceeded and makes no provider call when the DMC monthly package is spent"
  ],
  "tests": [
    "tests/server/assist-tenant.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/agents/tenant.ts",
      "    return await runAgent({ store: scopeStoreToRun(pgRunStore(db), db), model, quota: t => quotaExceededForTenant(db, t) }, agent, { tenantId, trigger: input.trigger, prompt: input.prompt });",
      "    return await runAgent({ store: scopeStoreToRun(pgRunStore(db), db), model }, agent, { tenantId, trigger: input.trigger, prompt: input.prompt });"
    ]
  ]
};
