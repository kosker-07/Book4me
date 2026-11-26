// Mutation M36 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M36",
  "what": "Browser idle expiry not enforced",
  "expect": [
    "S1-126 SI4 idle beyond 60 minutes returns 401"
  ],
  "tests": [
    "tests/server/security.test.ts",
    "tests/server/session-idle.test.ts"
  ],
  "edits": [
    [
      "server/security.ts",
      "const exp = claims.max === undefined ? nowSec + TOKEN_TTL_SECONDS : Math.min(nowSec + IDLE_TTL_SECONDS, claims.max);",
      "const exp = claims.max === undefined ? nowSec + TOKEN_TTL_SECONDS : claims.max;"
    ]
  ]
};
