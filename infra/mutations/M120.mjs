// Mutation M120 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M120",
  "what": "The masking helper returns the raw e-mail: lists and exports leak guest contact data again",
  "expect": [
    "S1-121a",
    "S1-121e"
  ],
  "tests": [
    "tests/server/masking.integration.test.ts"
  ],
  "edits": [
    [
      "server/masking.ts",
      "  return `${local[0]}***@${label[0]}***${suffix}`;",
      "  return value;"
    ]
  ]
};
