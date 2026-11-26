// Mutation M248 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M248",
  "what": "Transfer modülü kapısı kapsamlı kullanıcılar için atlanır (S1-268)",
  "expect": [
    "S1-268 the module gate and the tenant scope protect every job route"
  ],
  "tests": [
    "tests/server/transfer-ops.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-ops-routes.ts",
      "  await transferScope(pool, req.auth!.agencyId!);",
      "  await Promise.resolve();"
    ]
  ]
};
