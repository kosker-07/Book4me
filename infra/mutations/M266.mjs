// Mutation M266 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M266",
  "what": "60 saniyelik yeniden gönderme penceresi kaldırılır: art arda gönderim serbest kalır",
  "expect": [
    "S1-127 resend is limited to once per 60 s and five per hour"
  ],
  "tests": [
    "tests/server/email-otp.integration.test.ts"
  ],
  "edits": [
    [
      "server/email-otp-routes.ts",
      "    if (recent.minute > 0) throw httpError(429, \"OTP_RESEND_TOO_SOON\", { code: \"OTP_RESEND_TOO_SOON\" });\n",
      ""
    ]
  ]
};
