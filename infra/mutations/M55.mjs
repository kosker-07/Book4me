// Mutation M55 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M55",
  "what": "Force-password-change guard also blocks sign-out",
  "expect": [
    "F5-logout"
  ],
  "tests": [
    "tests/server/f5-password-reset.integration.test.ts"
  ],
  "edits": [
    [
      "server/http.ts",
      " && req.path!==\"/api/auth/logout\"",
      ""
    ]
  ]
};
