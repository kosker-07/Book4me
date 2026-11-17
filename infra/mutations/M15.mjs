// Mutation M15 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M15",
  "what": "Giriş kilidini kaldır",
  "expect": [
    "D1"
  ],
  "tests": [
    "tests/server/distribution-rules.integration.test.ts",
    "tests/server/dmc-isolation.integration.test.ts",
    "tests/server/security.test.ts",
    "tests/server/v1-flows.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "    if (loginThrottled({",
      "    if (false && loginThrottled({"
    ]
  ]
};
