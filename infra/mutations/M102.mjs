// Mutation M102 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M102",
  "what": "Identity masking disabled: a buyer and a seller on the same case see each other's name and agency id",
  "expect": [
    "S1-187"
  ],
  "tests": [
    "tests/server/crm4a-cases.test.ts"
  ],
  "edits": [
    [
      "server/crm/cases.ts",
      "  const mask = !operator && !sameTenant;",
      "  const mask = false;"
    ]
  ]
};
