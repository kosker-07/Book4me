// Mutation M107 — Transfer scope gate becomes a no-op: a DMC with hotel-only scope uploads transfers.
export default {
  "id": "M107",
  "what": "Transfer scope gate no longer throws: a DMC whose scope lacks transfer can create and upload transfer contracts",
  "expect": [
    "S1-203 a"
  ],
  "tests": [
    "tests/server/tr2b-transfer-contract-routes.test.ts"
  ],
  "edits": [
    [
      "server/transfer-contract-routes.ts",
      "  transferScope({ contractServices: agency?.contract_services ?? [], dmcContractServices: dmc?.services ?? [] });",
      "  hasTransferScope({ contractServices: agency?.contract_services ?? [], dmcContractServices: dmc?.services ?? [] });"
    ]
  ]
};
