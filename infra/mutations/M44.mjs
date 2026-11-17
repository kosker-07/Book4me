// Mutation M44 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M44",
  "what": "docLang ignored in voucher (always en)",
  "expect": [
    "DL2"
  ],
  "tests": [
    "tests/server/document-language.integration.test.ts"
  ],
  "edits": [
    [
      "server/voucher.ts",
      "    const lang = docLangOf(v.docLang);",
      "    const lang = \"en\";"
    ]
  ]
};
