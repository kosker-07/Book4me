// Mutation M419 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M419",
  "what": "ATLAS export card never reaches the ask response: the runtime drops the files it collected",
  "expect": [
    "S1-118d ask response carries the file card"
  ],
  "tests": [
    "tests/server/atlas-export.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/runtime.ts",
      "return { runId, status, text, approvals, ...(exportCards.length ? { files: exportCards } : {}), ...(reason ? { error: reason } : {}) };",
      "return { runId, status, text, approvals, ...(reason ? { error: reason } : {}) };"
    ]
  ]
};
