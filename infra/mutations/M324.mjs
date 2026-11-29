// Mutation M324 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M324",
  "what": "%100 kota dolmuş sayılmaz: kota bittiği hâlde model çağrısı sürer (S2-A2)",
  "expect": [
    "A2-T03 a spent quota stops the run before any model call"
  ],
  "tests": [
    "tests/server/ai-pkg-meter.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/package.ts",
      "  return pct >= 100;",
      "  return false;"
    ]
  ]
};
