// Mutation M420 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M420",
  "what": "S1-377b the confirm no longer stops on a contract question the reader had to ask",
  "expect": [
    "S1-377b"
  ],
  "tests": [
    "tests/server/contract-import.integration.test.ts"
  ],
  "edits": [
    [
      "server/contract-import-routes.ts",
      "  if (unreadRows.length || openQuestions.length) {",
      "  if (unreadRows.length) {"
    ]
  ]
};
