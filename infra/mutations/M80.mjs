// Mutation M80 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M80",
  "what": "S1-072 language write loses its user scope: one PATCH rewrites every user's language",
  "expect": [
    "S1-072d"
  ],
  "tests": [
    "tests/server/user-language.integration.test.ts"
  ],
  "edits": [
    [
      "server/language-routes.ts",
      "\"UPDATE users SET language = $1 WHERE id = $2 RETURNING language\"",
      "\"UPDATE users SET language = $1 WHERE $2::uuid IS NOT NULL RETURNING language\""
    ]
  ]
};
