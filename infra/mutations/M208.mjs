// Mutation M208 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M208",
  "what": "Sales report drops the tenant scope: a DMC sees every tenant's bookings and CSV rows",
  "expect": [
    "S1-003 DMC sales report and CSV export contain only the caller's own rows"
  ],
  "tests": [
    "tests/server/tenant-scope-s1-001-003.integration.test.ts"
  ],
  "edits": [
    [
      "server/report-routes.ts",
      "      WHERE ($1::boolean OR h.owner_agency_id = $2 OR a.parent_agency_id = $2)\n",
      "      WHERE ($1::boolean OR true)\n"
    ]
  ]
};
