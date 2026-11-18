// Mutation M45 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M45",
  "what": "docLang ignored in proforma (always en)",
  "expect": [
    "DL3"
  ],
  "tests": [
    "tests/server/document-language.integration.test.ts"
  ],
  "edits": [
    [
      "server/proforma.ts",
      "    const lang = docLangOf(p.docLang);",
      "    const lang = \"en\";"
    ]
  ]
};
