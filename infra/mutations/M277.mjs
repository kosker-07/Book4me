// Mutation M277 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M277",
  "what": "Sözleşme kapsamı daraltılınca acente hizmetleri güncellenmez (S1-045b)",
  "expect": [
    "S1-045b narrowing the scope is effective at once and closes the dropped service"
  ],
  "tests": [
    "tests/server/dmc-contract-amend.integration.test.ts"
  ],
  "edits": [
    [
      "server/onboarding-routes.ts",
      "    await client.query(\"UPDATE agencies SET contract_services=$2 WHERE id=$1\",\n      [agencyId, contract.services.map((s: string) => s.toLowerCase())]);\n",
      ""
    ]
  ]
};
