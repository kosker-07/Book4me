// Mutation M421 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M421",
  "what": "S1-377d the confirm no longer stops on a cell the reader could not map",
  "expect": [
    "S1-377d"
  ],
  "tests": [
    "tests/server/contract-import.integration.test.ts"
  ],
  "edits": [
    [
      "server/contract-import-routes.ts",
      "  if (unreadRows.length || openQuestions.length) {",
      "  if (openQuestions.length) {"
    ]
  ]
};
