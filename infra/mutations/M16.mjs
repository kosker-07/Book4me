// Mutation M16 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M16",
  "what": "token_version kontrolünü kaldır",
  "expect": [
    "D2"
  ],
  "tests": [
    "tests/server/distribution-rules.integration.test.ts",
    "tests/server/dmc-markup.integration.test.ts",
    "tests/server/security.test.ts",
    "tests/server/v1-flows.integration.test.ts"
  ],
  "edits": [
    [
      "server/http.ts",
      "      || (user.agency_id && !user.agency_active) || user.token_version !== (claims.ver ?? 0)) {",
      "      || (user.agency_id && !user.agency_active)) {"
    ]
  ]
};
