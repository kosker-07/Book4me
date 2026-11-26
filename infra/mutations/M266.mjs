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
      "       ON CONFLICT (user_id) DO UPDATE SET last_sent_at = now()\n       WHERE email_otp_send_claims.last_sent_at < now() - interval '${RESEND_WINDOW_SECONDS} seconds'\n",
      "       ON CONFLICT (user_id) DO UPDATE SET last_sent_at = now()\n"
    ]
  ]
};
