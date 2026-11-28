// Mutation M347 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M347",
  "what": "The from bound is dropped, so the date range only caps the end",
  "expect": [
    "CI2 from/to narrows on created_at"
  ],
  "tests": [
    "tests/server/list-filter-2.integration.test.ts"
  ],
  "edits": [
    [
      "server/contract-import-routes.ts",
      "  if (q.from) preds.push(bind => `ci.created_at >= ${bind(q.from)}::date`);\n",
      ""
    ]
  ]
};
