// Mutation M265 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M265",
  "what": "Tek kullanımlık koruması kaldırır: kullanılmış kod ikinci kez de kabul edilir",
  "expect": [
    "S1-127 a 6-digit code is mailed, valid 10 minutes, stored only as a hash and never returned"
  ],
  "tests": [
    "tests/server/email-otp.integration.test.ts"
  ],
  "edits": [
    [
      "server/email-otp-routes.ts",
      "const consumed = (await pool.query(\"UPDATE email_otp_challenges SET used_at=now() WHERE id=$1 AND used_at IS NULL AND expires_at > now() RETURNING id\", [c.id]))",
      "const consumed = (await pool.query(\"UPDATE email_otp_challenges SET used_at=now() WHERE id=$1 AND used_at IS NULL RETURNING id\", [c.id]))"
    ],
    [
      "server/email-otp-routes.ts",
      "verified = (await pool.query(\"UPDATE email_otp_challenges SET used_at=now() WHERE id=$1 AND used_at IS NULL AND expires_at > now() RETURNING id\", [c.id]))",
      "verified = (await pool.query(\"UPDATE email_otp_challenges SET used_at=now() WHERE id=$1 AND used_at IS NULL RETURNING id\", [c.id]))"
    ]
  ]
};
