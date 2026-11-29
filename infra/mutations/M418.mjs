// Mutation M418 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M418",
  "what": "S1-379b a number answer accepts zero and negatives again",
  "expect": ["S1-379b"],
  "tests": ["tests/server/contract-formats.integration.test.ts"],
  "edits": [["server/contract-import-routes.ts", "  if (type === \"number\") {\n    const n = Number(value.replace(\",\", \".\"));\n    return /^\\d+(?:[.,]\\d+)?$/.test(value) && Number.isFinite(n) && n > 0;\n  }", "  if (type === \"number\") return /^-?\\d+(?:[.,]\\d+)?$/.test(value);"]]
};
