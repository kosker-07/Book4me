// Mutation M68 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M68",
  "what": "S1.11 search tenant scope dropped: every tenant searches the whole platform",
  "expect": [
    "S1-110a",
    "S1-110b"
  ],
  "tests": [
    "tests/server/global-search.integration.test.ts"
  ],
  "edits": [
    [
      "server/workspace-routes.ts",
      "  if (isPlatformWide(req.auth!.role)) return { sql: \"true\", params: [] as unknown[] };",
      "  return { sql: \"true\", params: [] as unknown[] };"
    ]
  ]
};
