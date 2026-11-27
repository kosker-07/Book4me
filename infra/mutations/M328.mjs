// Mutation M328 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M328",
  "what": "Assistant report tool drops the role gate: a sub agency asks for the operator audit report and gets a file",
  "expect": [
    "S1-119a a role without the export right gets the reason, no file, no audit row",
    "S1-119b a foreign tenant asking for an operator report gets no file"
  ],
  "tests": [
    "tests/server/atlas-export.integration.test.ts"
  ],
  "edits": [
    [
      "server/export-reports.ts",
      "  if (!def.roles.includes(scope.role)) throw httpError(403, \"REPORT_FORBIDDEN\");\n",
      ""
    ]
  ]
};
