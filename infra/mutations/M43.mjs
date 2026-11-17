// Mutation M43 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M43",
  "what": "Document language validation removed (DMC route)",
  "expect": [
    "DL1"
  ],
  "tests": [
    "tests/server/document-language.integration.test.ts"
  ],
  "edits": [
    [
      "server/dmc-routes.ts",
      "if(hasLang&&![\"en\",\"tr\",\"ar\",\"ru\"].includes(body.documentLanguage))throw httpError(400,\"INVALID_DOCUMENT_LANGUAGE\");",
      "if(false&&hasLang&&![\"en\",\"tr\",\"ar\",\"ru\"].includes(body.documentLanguage))throw httpError(400,\"INVALID_DOCUMENT_LANGUAGE\");"
    ]
  ]
};
