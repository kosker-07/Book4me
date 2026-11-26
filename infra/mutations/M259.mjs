// Mutation M259 — any active sub-agency is accepted as an open-for-sale target (S1-253 leak).
export default {
  "id": "M259",
  "what": "Yabancı alt acente satış hedefi olarak kabul edilir",
  "expect": [
    "S1-253 operator sale targets exclude DMC sub-agencies and include operator sub-agencies"
  ],
  "tests": [
    "tests/server/s1-250-257-product-ownership.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "  const own = target.type === \"sub\" && target.parent_agency_id === ownerAgencyId;",
      "  const own = target.type === \"sub\";"
    ]
  ]
};
