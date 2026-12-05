// Mutation M434 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M434",
  "what": "S1-379 the contract's excluded markets are read but no exclude rule is written, so an excluded guest is sold",
  "expect": [
    "S1-379 Granada"
  ],
  "tests": [
    "tests/server/contract-import-market.integration.test.ts"
  ],
  "edits": [
    [
      "server/contract-import-routes.ts",
      "VALUES ($1,$2,'exclude',$3::char(2),$4::uuid,$5) ON CONFLICT DO NOTHING",
      "VALUES ($1,$2,'include',$3::char(2),$4::uuid,$5) ON CONFLICT DO NOTHING"
    ]
  ]
};
