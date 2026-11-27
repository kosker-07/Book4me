// Mutation M345 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M345",
  "what": "Import list drops the owner scope, so one DMC reads another DMC's contract imports",
  "expect": [
    "CI5 another DMC sees only its own rows; bad input is 400 INVALID_FILTER"
  ],
  "tests": [
    "tests/server/list-filter-2.integration.test.ts"
  ],
  "edits": [
    [
      "server/contract-import-routes.ts",
      "  const scopeSql = platform ? \"true\" : \"owner_agency_id = $1\";\n  const scopeParams: unknown[] = platform ? [] : [req.auth!.agencyId];",
      "  const scopeSql = \"true\";\n  const scopeParams: unknown[] = platform ? [] : [];"
    ]
  ]
};
