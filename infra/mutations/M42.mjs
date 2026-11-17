// Mutation M42 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M42",
  "what": "Document language validation removed (admin route)",
  "expect": [
    "DL1"
  ],
  "tests": [
    "tests/server/document-language.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "  if (b.documentLanguage !== undefined && ![\"en\",\"tr\",\"ar\",\"ru\"].includes(b.documentLanguage))",
      "  if (false && b.documentLanguage !== undefined && ![\"en\",\"tr\",\"ar\",\"ru\"].includes(b.documentLanguage))"
    ]
  ]
};
