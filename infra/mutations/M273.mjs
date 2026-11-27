// Mutation M273 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M273",
  "what": "Operatör anahtarı sözleşme hakkı olmadan açılır: enable yolundaki own_domain_right koşulu düşürülür",
  "expect": [
    "S1-048a: without the contract right the operator switch is refused and the address stays standard"
  ],
  "tests": [
    "tests/server/dmc-own-domain.integration.test.ts"
  ],
  "edits": [
    [
      "server/onboarding-routes.ts",
      "    if (!(await ownDomainRightOfLatest(client, id))) throw httpError(409, \"OWN_DOMAIN_NOT_IN_CONTRACT\");",
      "    // M273: the contract-right check is removed"
    ]
  ]
};
