// Mutation M377 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M377",
  "what": "A run with no eligible provider is recorded as failed again: the queue branch is dropped, so the operator is never alerted",
  "expect": [
    "S2-A4-T06"
  ],
  "tests": [
    "tests/server/ai-router.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/runtime.ts",
      "    if (e instanceof NoProviderError) {",
      "    if (e instanceof NoProviderError && false) {"
    ]
  ]
};
