// Mutation M76 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M76",
  "what": "S1.11 result cap dropped: limit from the client is used unchecked",
  "expect": [
    "S1-110c"
  ],
  "tests": [
    "tests/server/global-search.integration.test.ts"
  ],
  "edits": [
    [
      "server/workspace-routes.ts",
      "Math.min(Math.floor(requested), MAX_LIMIT)",
      "Math.floor(requested)"
    ]
  ]
};
