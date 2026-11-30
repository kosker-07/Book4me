// Mutation M413 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M413",
  "what": "S1-350k the name-only PATCH resurrects the status write: it sets active again, so a concurrent activation is silently undone",
  "expect": [
    "S1-350k",
    "S1-350k2"
  ],
  "tests": [
    "tests/server/s1-350-me-profile.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "      ? \"UPDATE users SET full_name = $3 WHERE id = $1 AND active = $2 RETURNING id, email, role, agency_id, active, full_name\"",
      "      ? \"UPDATE users SET active = $2, full_name = $3 WHERE id = $1 RETURNING id, email, role, agency_id, active, full_name\""
    ]
  ]
};
