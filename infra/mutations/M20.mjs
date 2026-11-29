// Mutation M20 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M20",
  "what": "Uygun olmayan kontrat aramada yarışsın (başka pazarın fiyatına düşüş)",
  "expect": [
    "N05"
  ],
  "tests": [
    "tests/server/nationality.integration.test.ts"
  ],
  "edits": [
    [
      "server/search-flex.ts",
      "      return e.eligible;   // ineligible contracts never compete and are never shown",
      "      return true;"
    ]
  ]
};
