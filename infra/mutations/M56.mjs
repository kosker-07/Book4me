// Mutation M56 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M56",
  "what": "TOTP-gated login audited as a completed login",
  "expect": [
    "S1-122"
  ],
  "tests": [
    "tests/server/f4-totp.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "await audit(pool, user.id, user.agency_id, \"auth.password_verified\", \"user\", user.id);",
      "await audit(pool, user.id, user.agency_id, \"auth.login\", \"user\", user.id);"
    ]
  ]
};
