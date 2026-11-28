// Mutation M58 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M58",
  "what": "Recovery code consume is not atomic (check-then-write)",
  "expect": [
    "S1-122"
  ],
  "tests": [
    "tests/server/f4-totp.integration.test.ts"
  ],
  "edits": [
    [
      "server/totp-routes.ts",
      "    WHERE u.id=$1 AND u.totp_recovery_hashes @> to_jsonb($2::text)\n    RETURNING u.id`,[u.id,digest])).rowCount===1;",
      "    WHERE u.id=$1 AND (u.totp_recovery_hashes @> to_jsonb($2::text) OR TRUE)\n    RETURNING u.id`,[u.id,digest])).rowCount===1;"
    ]
  ]
};
