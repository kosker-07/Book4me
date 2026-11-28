// Mutation M374 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M374",
  "what": "Publication list is master-only again and the parent lookup ignores active/master (S1-347h, S1-347i)",
  "expect": [
    "S1-347h",
    "S1-347i"
  ],
  "tests": [
    "tests/server/prod-perm.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "adminRouter.get(\"/api/admin/publication-agencies\", ...productReaders,",
      "adminRouter.get(\"/api/admin/publication-agencies\", ...supportManagers,"
    ],
    [
      "server/admin-routes.ts",
      "    `SELECT a.parent_agency_id FROM agencies a JOIN agencies p ON p.id = a.parent_agency_id\n      WHERE a.id = $1 AND a.can_load_products AND a.parent_agency_id IS NOT NULL\n        AND p.active AND p.type = 'master'`,",
      "    'SELECT parent_agency_id FROM agencies WHERE id = $1 AND can_load_products AND parent_agency_id IS NOT NULL',"
    ]
  ]
};
