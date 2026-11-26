// Mutation M239 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M239",
  "what": "DMC hedef kapsamı gevşetilir: herhangi bir alt acente hedeflenebilir",
  "expect": [
    "S1 ANN b — a DMC may target only its own sub-agencies"
  ],
  "tests": [
    "tests/server/announcements.integration.test.ts"
  ],
  "edits": [
    [
      "server/announcement-routes.ts",
      "      \"SELECT count(*)::int AS n FROM agencies WHERE parent_agency_id = $1 AND id = ANY($2::uuid[])\",",
      "      \"SELECT count(*)::int AS n FROM agencies WHERE parent_agency_id IS NOT NULL AND id = ANY($2::uuid[])\","
    ]
  ]
};
