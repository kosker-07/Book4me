// Mutation M396 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M396",
  "what": "ledger dışa aktarımı taraf (party) satır kısıtını kaybeder, DMC başka tarafların satırlarını dosyada görür",
  "expect": [
    "S1-111x ledger export as masterA with book=operator returns only own-party lines",
    "S1-111y the same with kind + currency filters"
  ],
  "tests": [
    "tests/server/finance-tenant.integration.test.ts"
  ],
  "edits": [
    [
      "server/finance-routes.ts",
      "        WHERE ${scope} AND (l.party_agency_id = $2 OR $2::uuid IS NULL)\n        ORDER BY e.posted_at, e.id, l.id LIMIT ${exportRowCap() + 1}",
      "        WHERE ${scope}\n        ORDER BY e.posted_at, e.id, l.id LIMIT ${exportRowCap() + 1}"
    ]
  ]
};
