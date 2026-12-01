// Mutation M50 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M50",
  "what": "F4 privileged login bypasses TOTP",
  "expect": [
    "F4"
  ],
  "tests": [
    "tests/server/f4-totp.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "if (process.env.TOTP_ENFORCE === \"true\" && [\"system_admin\",\"back_office\",\"master_agency\",\"sub_agency\"].includes(user.role)) {",
      "if (false) {"
    ]
  ]
};
