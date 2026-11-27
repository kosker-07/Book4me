// Mutation M327 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M327",
  "what": "Stored export file loses its owner binding: any signed-in user who guesses the link token downloads another user's report",
  "expect": [
    "S1-119c the link opens for the asking user only"
  ],
  "tests": [
    "tests/server/atlas-export.integration.test.ts"
  ],
  "edits": [
    [
      "server/export-files.ts",
      "  if (!row || row.user_id !== userId) throw httpError(404, \"NOT_FOUND\");",
      "  if (!row) throw httpError(404, \"NOT_FOUND\");"
    ]
  ]
};
