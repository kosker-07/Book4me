// Mutation M185 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M185",
  "what": "DMC scoping removed: every DMC may read any customer 360",
  "expect": [
    "S1-180f: a DMC sees only its own sub-agencies and itself; another DMC is 404"
  ],
  "tests": [
    "tests/server/crm-360.integration.test.ts"
  ],
  "edits": [
    [
      "server/crm-360.ts",
      "    || target.parent_agency_id === auth.agencyId;",
      "    || true;"
    ]
  ]
};
