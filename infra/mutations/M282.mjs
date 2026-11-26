// Mutation M282 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M282",
  "what": "Departman monitöründe DMC scope cümlesi düşürülür: her DMC başka DMC'nin sayılarını görür",
  "expect": [
    "S1-199 every department monitor count equals the length of the list it opens",
    "S1-199b a DMC sees only its own department monitor counts, never another DMC's"
  ],
  "tests": [
    "tests/server/s1-199-department-monitor.integration.test.ts"
  ],
  "edits": [
    [
      "server/backoffice-scope.ts",
      "  : { sql: \"EXISTS (SELECT 1 FROM hotels hs WHERE hs.id = b.hotel_id AND hs.owner_agency_id = $X) AND b.status <> 'awaiting_credit_approval'\", params: [req.auth!.agencyId] as unknown[] };",
      "  : { sql: \"b.status <> 'awaiting_credit_approval'\", params: [] as unknown[] };"
    ]
  ]
};
