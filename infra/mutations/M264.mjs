// Mutation M264 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M264",
  "what": "Beş yanlış deneme sınırı kaldırılır: kod yanlış denemelerden sonra da geçerli kalır",
  "expect": [
    "S1-127 the sixth wrong attempt invalidates the code"
  ],
  "tests": [
    "tests/server/email-otp.integration.test.ts"
  ],
  "edits": [
    [
      "server/email-otp-routes.ts",
      "  await pool.query(\n    \"UPDATE email_otp_challenges SET attempts=attempts+1, used_at=CASE WHEN attempts+1 >= $2 THEN now() ELSE used_at END WHERE id=$1\",\n    [c.id, MAX_ATTEMPTS]);",
      "  await pool.query(\n    \"UPDATE email_otp_challenges SET attempts=attempts+1 WHERE id=$1\",\n    [c.id]);"
    ]
  ]
};
