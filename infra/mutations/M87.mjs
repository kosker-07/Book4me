// Mutation M87 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M87",
  "what": "Content sync drops the incremental lastUpdateTime cursor: every run asks for the full catalogue, so the second run no longer requests only updates",
  "expect": [
    "S4.5-3"
  ],
  "tests": [
    "tests/server/hotelbeds-content-sync.integration.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/hotelbeds/content-sync.ts",
      "    if (lastUpdateTime) params.set(\"lastUpdateTime\", lastUpdateTime);",
      "    // (mutant) M87: the incremental lastUpdateTime cursor is no longer sent"
    ]
  ]
};
