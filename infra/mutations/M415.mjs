// Mutation M415 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M415",
  "what": "S1-374b the child count in the capacity note is dropped, so an extra bed is never allowed",
  "expect": [
    "S1-374b"
  ],
  "tests": [
    "tests/server/contract-import.integration.test.ts"
  ],
  "edits": [
    [
      "server/contract-import/grid-reader.ts",
      "    if (m[2]) children = Math.max(children, Number(m[2]));",
      "    if (m[2]) children = Math.max(children, 0);"
    ]
  ]
};
