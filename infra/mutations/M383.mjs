// Mutation M383 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M383",
  "what": "Retry guard disabled: a replayed model call writes its tokens and provider cost twice (S2-A2)",
  "expect": [
    "A2-T04b a retried call through the real store is counted once"
  ],
  "tests": [
    "tests/server/ai-pkg-meter.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/store.ts",
      "      if (!claimed) return;",
      "      if (!claimed && false) return;"
    ]
  ]
};
