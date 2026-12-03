// Mutation M418 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M418",
  "what": "S1-379b a number answer takes a sign again (negative amount)",
  "expect": [
    "S1-379b"
  ],
  "tests": [
    "tests/server/contract-formats.integration.test.ts"
  ],
  "edits": [
    [
      "server/contract-import-routes.ts",
      "  if (type === \"number\") return /^\\d+(?:[.,]\\d+)?$/.test(value);",
      "  if (type === \"number\") return /^-?\\d+(?:[.,]\\d+)?$/.test(value);"
    ]
  ]
};
