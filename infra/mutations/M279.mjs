// Mutation M279 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M279",
  "what": "hasExceptions=false is ignored, so clean imports show up in the exceptions list",
  "expect": [
    "CI4 hasExceptions=true reads plan errors; false is the complement"
  ],
  "tests": [
    "tests/server/list-filter-2.integration.test.ts"
  ],
  "edits": [
    [
      "server/contract-import-routes.ts",
      "  if (hasExceptions !== undefined) preds.push(() => hasExceptions ? planErrorsSql : `NOT ${planErrorsSql}`);",
      "  if (hasExceptions === true) preds.push(() => planErrorsSql);"
    ]
  ]
};
